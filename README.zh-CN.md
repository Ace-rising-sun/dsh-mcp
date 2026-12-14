# DSH MCP

[English](README.md)

为 MCP 客户端提供本机 DeepSeek Harness（dsh）的**已有会话与定时任务**查询和跟进能力。独立工具，不依赖任何聊天机器人或其他个人项目。

**只安装一个 dsh 插件，客户端使用原生 MCP 直接连接。** MCP 服务端运行在 dsh 内部，采用标准 HTTP MCP 和独立令牌，复用原生会话和调度服务；不需要 Codex 插件、插件市场或常驻转发程序。已实测 Codex 和标准 MCP SDK；Claude Code 可按 HTTP MCP 配置接入，尚未进行本项目实机验收。自动配置脚本目前面向 Codex。

项目原名 Codex DSH。为兼容现有安装，包名、插件技术 ID、凭据命名空间及已有 Codex MCP 配置项沿用 `codex-dsh`；插件界面展示为 **DSH MCP**。重装新版会升级现有插件。

## 安装

首版验证和声明支持 **dsh 0.3.0-rc.1**，需要 **Node.js 22.19+**。Codex 和 dsh 由同一系统用户运行。

1. 在 dsh「插件 → 添加插件」中粘贴 `https://github.com/Ace-rising-sun/dsh-mcp`，安装后启用 **DSH MCP**。仓库已包含运行产物，无需本地构建。升级已有第三方插件时，按 dsh 提示先卸载旧版；如提示需要重启，先结束现有工作。
2. 需要接入 Codex 时，从 [Releases](https://github.com/Ace-rising-sun/dsh-mcp/releases) 下载源码压缩包并解压。
3. 在解压目录运行 `node install.mjs`，注册 Codex 原生 HTTP MCP，再重载 Codex。安装器自动读取本机连接资料，通过 Codex 自带的配置接口保留其他配置和注释，写入前生成私有备份；只有发现 9 个工具并读到真实 `dsh_info` 后才报告成功。不会重启 dsh 或已有机器人，不改其他项目。
4. 运行 `node dist/cli.mjs status` 检查实时连接。Windows 若 PATH 只有 `codex.cmd`，先将 `CODEX_EXECUTABLE` 指向原生 Codex 可执行文件。

离线安装可使用 Release 的 `dsh-mcp-0.2.1.tgz` 或解压目录。Web profile 可用 `dsh plugin --profile web add https://github.com/Ace-rising-sun/dsh-mcp`。

自定义 dsh 数据目录或多个实例时，明确选择目标：

```sh
node install.mjs --home /path/to/dsh-home --instance web
```

`CODEX_HOME` 可指定要修改的 Codex 配置目录。需要支持 App Server 配置接口的 Codex CLI，CI 基线为 0.170.0。其他 MCP 客户端可用同一个 HTTP 地址与令牌；仅支持 stdio 的客户端仍可选用 `node dist/cli.mjs serve`，默认安装不使用该转发程序。

从 0.1.x 升级时，安装器在原生 MCP 验证通过后移除旧的 **Codex 侧**插件注册，保留旧版本文件。已运行的 dsh 插件 v0.1.0 可以直接使用，不需要为本次迁移重启。建议使用固定端口；端口变化后重新运行安装器更新地址。完整配置见[英文说明](README.md#dsh-configuration)。

## 能做什么

- 按标题、ID、工作目录找已有会话，读取历史、工具结果、执行状态和待交互事项。
- 向明确指定的会话补充要求，保留 `requestId` 核对回执；取消当前执行后回读状态。
- 查询定时任务的计划、时区、状态、目标及投递历史，再沿目标会话检查实际结果。
- 使用事件游标分页；长文本明确标记截断并可按 `eventSeq`、`textOffset` 分段读完。

例如：“看看昨晚的任务跑了吗，读一下对应会话的结果。”“把这个补充要求发到那条会话，再核对接收情况。”

**接收成功不等于执行成功，定时投递记录也不等于业务完成。** 历史缺失或已清理时如实报告未知。原有审批继续由 dsh 处理，本插件不自动批准。首版不修改定时计划、不代答审批、不主动发送通知。

## 数据与安全

服务只监听本机回环地址，校验独立令牌及 Host/Origin。令牌由 dsh 凭据服务保存，连接文件写入 dsh 私有数据目录；安装器还会把令牌写入本机 Codex `config.toml`，配置备份位于 `<CODEX_HOME>/backups/`。这些文件不会加密，macOS/Linux 权限设为 0600，不应对外分享。仓库与日志不包含用户令牌。令牌持有者具有该实例的读取及已启用操作权限，不提供按企微群或其他聊天入口的独立权限隔离。设 `allowWrites: false` 可以在服务端禁止发送和取消。

不要自动重试写请求。网络断开后可能已接收，需用原请求 ID 查 `dsh_receipt` 与状态；不能因一次未查到就盲目重发。dsh 停止时工具不可用。

## 开发

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run check
```

原生集成验证使用安装应用内的真实 dsh 代码、独立数据目录及固定模型响应，不执行真实治理任务。详见[验证报告](docs/feasibility.md)。源码采用 MIT，第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
