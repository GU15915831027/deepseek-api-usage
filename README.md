# DeepSeek API 剩余用量

DeepSeek Harness（DSH）插件：在 Web GUI 中显示 DeepSeek 账户的剩余余额，并按 token 用量估算每次模型调用的花费。

> Show your DeepSeek account balance and the estimated cost of every model call inside DeepSeek Harness.

## 功能

- **剩余余额**：读取已登录 DeepSeek 账户的充值余额与赠送余额，显示在会话标题栏。
- **每次调用花费**：监听每个模型请求的 token 用量（输入、输出、缓存命中），按价目表估算单次成本并记录到本地账本。
- **仪表盘**：点击标题栏「后台任务」旁边的钱包按钮，弹出仪表盘浮层：
  - 余额（充值 + 赠送）
  - 今日 / 累计花费与调用次数
  - 累计输入、输出、缓存命中 token
  - 当前价目
  - 最近 60 次调用的时间、模型、输入/输出 token、单次费用
- **不干扰宿主**：聊天框下方保持 DSH 自带的状态条（轮/步、缓存命中、上下文百分比），插件不注册该位置。
- **持久化**：账本保存在 `$DSH_HOME/deepseek-usage/stats.json`，重启后累计数据保留。

## 安装

要求 DSH 桌面版或 Web 版（`dsh web`），且已登录 DeepSeek 账户。

1. 把本仓库目录放到任意位置（例如 `~/dsh-plugins/deepseek-usage`）。
2. 打开 DSH 的 **设置 → 插件 → 添加插件**，选择该目录，或使用 `plugin_manager` 的 `install_bundle` 指向该目录。
3. 启用后刷新页面。会话标题栏「后台任务」旁会出现钱包按钮。

## 配置

在插件行的 `config` 中可覆盖货币与价目：

```yaml
- id: deepseek-usage
  name: '@local/deepseek-usage'
  config:
    currency: CNY
    prices:
      'deepseek-flash': { cacheHit: 0.05, cacheMiss: 0.5, output: 2 }
      'deepseek-chat': { cacheHit: 0.2, cacheMiss: 2, output: 3 }
```

价格单位为 `元 / 百万 tokens`。默认值（2026 年校准）：

| 模型 | 输入（缓存命中） | 输入（未命中） | 输出 |
| --- | --- | --- | --- |
| `deepseek-flash` | 0.05 元 | 0.5 元 | 2 元 |
| `deepseek-chat` / `deepseek-reasoner` | 0.2 元 | 2 元 | 3 元 |

费用为**估算值**，以账户实际扣费为准。官方调价时请同步更新 `config.prices`。

## 工作原理

- **Host 侧**（`index.js`）
  - 通过 `deepseekAccount` 服务读取钱包余额。
  - 挂载 `llm/stream` 瀑布监听，从流中的 `usage` 分块读取 token 用量，按价目累计成本。
  - 在本地 Web 服务器注册 `/dsh-usage` 路由，返回余额、统计与最近调用。
- **Client 侧**（`client.js`）
  - 在 `conversation.session.header.actions` 注册余额按钮。
  - 在 `shell.overlay` 注册仪表盘浮层，按需轮询 `/dsh-usage`。

## 数据与隐私

- 插件不读取、不保存 API Key；余额通过 DSH 已登录账户查询。
- 账本只包含调用时间、会话 id、模型名、token 数与估算费用，保存在本机。
- 调用记录最多保留 400 条，按日汇总最多保留 60 天。

## 兼容性

- 面向 DSH 0.2.x（`@deepseek-ai/dsh-client-ui-chat` 等）；使用 `deepseek-account` provider 时最准确。
- 其它兼容 OpenAI 的 provider 也能统计 token，但价目需自行配置。

## 许可

MIT
