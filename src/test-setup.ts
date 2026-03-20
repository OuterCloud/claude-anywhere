// 全局测试环境初始化：在所有模块加载前设置必需环境变量

process.env["REDIS_HOST"] = "localhost";
process.env["AUTH_TOKEN"] = "test-auth-token";
