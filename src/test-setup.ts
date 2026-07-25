// 全局测试环境初始化：在所有模块加载前设置必需环境变量

process.env["REDIS_HOST"] = "localhost";
process.env["AUTH_TOKEN"] = "test-auth-token";
// 记忆系统测试默认使用内存数据库，避免在磁盘上产生文件
process.env["SQLITE_DB_PATH"] = ":memory:";
