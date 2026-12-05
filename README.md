# dsh-approval-timeout

> **这是一个 AGENT 方向的仓库** —— DSH（DeepSeek Harness）插件：审批没人答就自动拒（超时 fail-closed）。


DSH 宿主插件：**审批没人答就自动拒**——给 `ApprovalService.decide()` 包一层超时，到点结算 `'rejected'`（fail-closed）。

## 它解决什么

审批请求挂起来后，人不在就无限期挂着：会话卡住、预算空转。本插件把超时包在 `decide()` 上：到点自动拒绝，且**不点任何 UI 按钮**——界面上的提问框留着，人回来自己关。

## 为什么包 `decide()` 而不是 `request()`

`request()` 的结构是：`append('approval/asked') → await decide() → append('approval/decided')`。提前从 `request()` 返回会造成「一次 asked、两次 decided」，审计对不上；把超时包在 `decide()` 上，只会产生一条 decided，日志仍成对。

## 装法

```powershell
# 1) 放进插件目录（或 file: 依赖）
New-Item -ItemType Junction -Path "$env:USERPROFILE\.dsh\profiles\web\node_modules\dsh-approval-timeout" -Target "<你的目录>"

# 2) profile 的 cordis.patch.yml 末尾加：
- insert:
    - id: approval-timeout
      name: dsh-approval-timeout
      config:
        timeoutMs: 1800000

# 3) 重启宿主
```

## 配置

| 来源 | 优先级 |
|---|---|
| `config.timeoutMs` | 最高 |
| 环境变量 `DSH_APPROVAL_TIMEOUT_MS` | 次之 |
| 默认 | `30 分钟` |

`<= 0` 关闭插件。

## 行为

- 到点结算 `'rejected'`（绝不放行）；
- 原 `decide()` 还会继续挂着等回答，但结果被丢弃；
- 日志写 `<临时目录>/dsh-approval-timeout.log`，失败不影响审批链路。

## 自测

```powershell
node test.mjs
```

*MIT*
