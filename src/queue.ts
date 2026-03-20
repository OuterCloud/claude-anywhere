// Redis 任务队列：任务入队、出队、结果存储

import Redis from "ioredis";

import { config } from "./config";
import { logger } from "./logger";

/** 任务队列的 Redis key */
const QUEUE_KEY = "claude:tasks";

/** 结果存储的 Redis key 前缀 */
const RESULT_KEY_PREFIX = "claude:result:";

/** 历史记录的 Redis key */
const HISTORY_KEY = "claude:history";

/** 历史记录最大保留条数 */
const HISTORY_MAX_LEN = 100;

/** 结果默认过期时间（秒）：24 小时 */
const RESULT_TTL_SECONDS = 86400;

/** BLPOP 阻塞超时（秒），0 表示永久阻塞 */
const BLPOP_TIMEOUT = 5;

/** 任务队列最大长度，超出时拒绝入队 */
const QUEUE_MAX_LEN = 50;

/** 任务最大存活时间（毫秒），超过此时间未被消费则丢弃 */
const TASK_MAX_AGE_MS = 600000;

/**
 * 任务对象，由 Web UI 提交，存入 Redis 队列。
 */
export interface Task {
  /** 任务唯一 ID */
  readonly id: string;
  /** 用户提交的指令文本 */
  readonly text: string;
  /** 任务创建时间（ISO 字符串） */
  readonly createdAt: string;
}

/**
 * 任务结果对象，由电脑端执行完成后写回 Redis。
 */
export interface TaskResult {
  /** 对应任务 ID */
  readonly taskId: string;
  /** 执行输出内容 */
  readonly output: string;
  /** 是否执行成功 */
  readonly success: boolean;
  /** 完成时间（ISO 字符串） */
  readonly completedAt: string;
}

/**
 * 历史记录条目，存储用户指令与执行结果的摘要。
 */
export interface HistoryEntry {
  /** 用户提交的原始指令 */
  readonly prompt: string;
  /** 执行输出内容 */
  readonly output: string;
  /** 是否执行成功 */
  readonly success: boolean;
  /** 完成时间（ISO 字符串） */
  readonly completedAt: string;
}

/**
 * Redis 任务队列，封装任务的入队、出队和结果读写。
 */
export class TaskQueue {
  private readonly redis: Redis;
  /** 专用于 BLPOP 阻塞读取的连接，避免阻塞主连接 */
  private readonly blockingRedis: Redis;

  constructor() {
    // Redis 5 及以下不支持 AUTH username password，只传 password
    const redisOptions = {
      host: config.redisHost,
      port: config.redisPort,
      ...(config.redisUser ? { username: config.redisUser } : {}),
      ...(config.redisPassword ? { password: config.redisPassword } : {}),
      lazyConnect: true,
    };
    this.redis = new Redis(redisOptions);
    this.blockingRedis = new Redis(redisOptions);

    this.redis.on("error", (err: Error) => {
      logger.error({ err: err.message }, "Redis 连接错误");
    });
    this.blockingRedis.on("error", (err: Error) => {
      logger.error({ err: err.message }, "Redis 阻塞连接错误");
    });
  }

  /**
   * 连接 Redis，启动前调用。
   */
  async connect(): Promise<void> {
    await this.redis.connect();
    await this.blockingRedis.connect();
    logger.info(
      { host: config.redisHost, port: config.redisPort },
      "Redis 连接成功",
    );
  }

  /**
   * 将任务推入队列尾部（RPUSH）。
   * 队列长度超过上限时抛出错误，由调用方处理。
   *
   * @param task 要入队的任务对象
   * @throws Error 队列已满时抛出
   */
  async enqueue(task: Task): Promise<void> {
    const len = await this.redis.llen(QUEUE_KEY);
    if (len >= QUEUE_MAX_LEN) {
      throw new Error("任务队列已满，请稍后再试");
    }
    await this.redis.rpush(QUEUE_KEY, JSON.stringify(task));
    logger.info({ taskId: task.id }, "任务已入队");
  }

  /**
   * 阻塞等待并弹出队列头部任务（BLPOP）。
   * 超时后返回 null，调用方应循环重试。
   * 超过 TASK_MAX_AGE_MS 的过期任务会被自动丢弃。
   *
   * @returns 任务对象，或 null（超时或全部过期）
   */
  async dequeue(): Promise<Task | null> {
    const result = await this.blockingRedis.blpop(QUEUE_KEY, BLPOP_TIMEOUT);
    if (!result) {
      return null;
    }
    const [, raw] = result;
    const task = JSON.parse(raw) as Task;

    // 检查任务是否过期（超过 10 分钟未消费）
    const age = Date.now() - new Date(task.createdAt).getTime();
    if (age > TASK_MAX_AGE_MS) {
      logger.warn({ taskId: task.id, ageMs: age }, "任务已过期，丢弃");
      return null;
    }

    return task;
  }

  /**
   * 将任务结果写入 Redis，设置 TTL 自动过期。
   *
   * @param result 任务结果对象
   */
  async setResult(result: TaskResult): Promise<void> {
    const key = `${RESULT_KEY_PREFIX}${result.taskId}`;
    await this.redis.set(key, JSON.stringify(result), "EX", RESULT_TTL_SECONDS);
    logger.info({ taskId: result.taskId }, "任务结果已写入");
  }

  /**
   * 读取指定任务的结果。
   *
   * @param taskId 任务 ID
   * @returns 任务结果，或 null（不存在或已过期）
   */
  async getResult(taskId: string): Promise<TaskResult | null> {
    const key = `${RESULT_KEY_PREFIX}${taskId}`;
    const raw = await this.redis.get(key);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as TaskResult;
  }

  /**
   * 将历史记录条目追加到 Redis List，并裁剪到最大长度。
   *
   * @param entry 历史记录条目
   */
  async appendHistory(entry: HistoryEntry): Promise<void> {
    await this.redis.rpush(HISTORY_KEY, JSON.stringify(entry));
    // 保留最新的 HISTORY_MAX_LEN 条，超出部分从头部裁剪
    await this.redis.ltrim(HISTORY_KEY, -HISTORY_MAX_LEN, -1);
  }

  /**
   * 读取历史记录，按时间从新到旧排列，支持分页。
   *
   * @param limit 最多返回条数，默认 1
   * @param offset 跳过最新的条数（用于向上翻页），默认 0
   * @returns 历史记录数组
   */
  async getHistory(limit: number = 10, offset: number = 0): Promise<HistoryEntry[]> {
    // Redis List 末尾为最新，lrange(-offset-limit, -offset-1) 取指定窗口
    const end = offset === 0 ? -1 : -(offset + 1);
    const start = -(offset + limit);
    const raws = await this.redis.lrange(HISTORY_KEY, start, end);
    return raws
      .map((raw) => JSON.parse(raw) as HistoryEntry)
      .reverse();
  }

  /**
   * 清空所有历史记录。
   */
  async clearHistory(): Promise<void> {
    await this.redis.del(HISTORY_KEY);
  }

  /**
   * 断开 Redis 连接。
   */
  async disconnect(): Promise<void> {
    await this.redis.quit();
    await this.blockingRedis.quit();
  }
}

/** 全局单例任务队列 */
export const taskQueue = new TaskQueue();
