# 代码规范与最佳实践

## TypeScript 规范

- 所有变量、函数、类、接口必须有明确的类型注解，禁止使用 `any`（必要时用 `unknown` 替代）
- 优先使用 `interface` 定义对象结构，`type` 用于联合类型或工具类型
- 使用 `readonly` 修饰不可变属性
- 枚举值使用 `const enum` 或字符串字面量联合类型，避免运行时开销
- 异步函数统一使用 `async/await`，禁止混用 `.then()` 链式调用
- 错误处理必须使用 `try/catch`，不得忽略 catch 块（至少记录日志）

## 命名规范

- 文件名：`kebab-case`（如 `result-handler.ts`）
- 类名、接口名：`PascalCase`（如 `FeishuAdapter`、`IPlatformAdapter`）
- 函数名、变量名：`camelCase`（如 `parseMessage`、`senderId`）
- 常量：`UPPER_SNAKE_CASE`（如 `MAX_RETRY_COUNT`）
- 接口名以 `I` 开头（如 `IExecutor`、`ISessionStore`）
- 布尔变量以 `is`、`has`、`can`、`should` 开头（如 `isExecuting`、`hasError`）

## 注释规范

- 每个导出的函数、类、接口必须有 JSDoc 注释，说明用途、参数和返回值
- 复杂逻辑块前添加单行注释说明意图，而非描述代码本身做了什么
- TODO 注释格式：`// TODO(作者): 描述`
- 禁止提交无意义注释（如 `// 循环`、`// 返回结果`）

示例：

```typescript
/**
 * 将长文本按平台字数限制分割为多段。
 * @param text 原始文本内容
 * @param limit 单段最大字符数
 * @returns 分割后的文本段数组
 */
export function splitMessage(text: string, limit: number): string[] { ... }
```

## 单一职责原则

- 每个模块只做一件事：`config.ts` 只负责配置加载，`logger.ts` 只负责日志，`executor.ts` 只负责 CLI 调用
- 函数长度控制在 40 行以内；超出时拆分为更小的私有函数
- 类的公开方法不超过 7 个；超出时考虑拆分职责
- 禁止在 Adapter 中包含业务逻辑，禁止在 Dispatcher 中包含平台细节

## 错误处理规范

- 自定义错误类继承 `Error`，并设置 `name` 属性（如 `class TimeoutError extends Error`）
- 对外暴露的函数必须处理所有可预见的异常，不得让未捕获异常冒泡到顶层
- 子进程错误、网络错误、解析错误分别用不同错误类型区分
- 错误日志必须包含足够上下文（userId、platform、操作名称）

## 模块与依赖规范

- 每个文件顶部 import 顺序：Node.js 内置模块 → 第三方库 → 本地模块，组间空一行
- 禁止循环依赖；`index.ts` 作为组装入口，其他模块不得互相引用（除接口定义）
- 不得在模块顶层执行有副作用的代码（如网络请求、文件读写），统一在初始化函数中执行
- 导出时优先使用具名导出（named export），避免默认导出（default export）

## 代码整洁规范

- 函数参数不超过 3 个；超出时使用 options 对象
- 避免嵌套超过 3 层；使用提前返回（early return）减少嵌套
- 魔法数字必须提取为具名常量（如 `const MAX_RETRIES = 3`）
- 删除所有未使用的变量、导入和函数
- 字符串拼接使用模板字符串

## 测试规范

- 测试文件与源文件同目录，命名为 `*.test.ts`
- 每个测试用例描述清晰，格式：`"应该 [行为] 当 [条件]"`
- 属性测试（fast-check）每个属性最少运行 100 次迭代
- 每个属性测试顶部注释标注对应属性编号和名称
- Mock 只用于外部依赖（网络、子进程、文件系统），不 mock 被测模块内部逻辑
- 测试不得依赖执行顺序，每个测试独立可运行

## 安全规范

- 所有平台凭证（token、secret、key）只从环境变量读取，禁止硬编码
- 日志输出前必须经过脱敏处理（`token`、`secret`、`key`、`password` 替换为 `***`）
- 对外部输入（Webhook 请求体）进行类型校验，不信任任何未经验证的字段
- 子进程命令参数使用数组形式传入，禁止字符串拼接（防止命令注入）

## 每次修改后的验证流程

每完成一个任务或对代码做出任何修改后，必须按以下顺序执行验证，确保改动不引入新问题：

### 1. TypeScript 编译检查

```bash
npx tsc --noEmit
```

- 必须零错误通过，不得有任何类型错误
- 若有错误，必须修复后再继续下一步

### 2. ESLint 检查

```bash
npx eslint "src/**/*.ts" --max-warnings=0
```

- 使用 `--max-warnings=0`，warning 与 error 同等对待，必须全部清零
- 禁止用 `// eslint-disable` 注释绕过规则，除非有充分理由并附上说明注释
- 常见需关注的规则：`@typescript-eslint/no-explicit-any`、`@typescript-eslint/no-unused-vars`、`no-console`

### 3. 单元测试与属性测试

```bash
npx vitest run
```

- 所有测试必须通过，不得有失败或跳过（`skip`）的用例
- 新增代码必须有对应测试覆盖，不得降低整体覆盖率

### 验证顺序规则

- 必须按 编译 → ESLint → 测试 的顺序执行，前一步失败则停止并修复
- 每个任务完成后，在标记任务为完成之前，必须完成上述全部验证
- 若验证发现问题，修复后需重新从第一步开始验证
