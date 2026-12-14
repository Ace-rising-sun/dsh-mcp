# Codex DSH

[English](README.md)

让 Codex 查询和跟进本机 DeepSeek Harness（dsh）的**已有会话与定时任务**。独立工具，不依赖任何聊天机器人或其他个人项目。

MCP 服务端运行在 dsh 内部，复用原生会话和调度服务；Codex 侧只负责读取本机连接资料和转发 MCP。因此桌面、CLI，以及使用本机 Codex 的其他入口可以共用。

## 安装

首版验证和声明支持 **dsh 0.3.0-rc.1**，需要 **Node.js 22.19+**。Codex 和 dsh 由同一系统用户运行。

1. 从 [Releases](https://github.com/Ace-rising-sun/codex-dsh/releases) 下载源码压缩包并解压。运行产物已包含在包内，无需构建。
2. 在 dsh「插件」页面安装解压目录或 Release 的 `.tgz`，选中启用。需要重启时，先结束现有工作。Web 版也可用 `dsh plugin --profile web add /path/to/codex-dsh-0.1.2.tgz`。
3. 在解压目录运行 `node install.mjs`，安装 Codex 本地插件，再重载 Codex。安装器不重启 dsh 或已有机器人，不改其他项目。
4. 运行 `node dist/cli.mjs status` 检查实时连接。Windows 若 PATH 只有 `codex.cmd`，先将 `CODEX_EXECUTABLE` 指向原生 Codex 可执行文件。

也可只注册 MCP：

```sh
codex mcp add codex-dsh -- node /absolute/path/to/codex-dsh/dist/cli.mjs serve
```

两种注册方式选一种。使用自定义 dsh 数据目录时，在连接程序参数增加 `--home /path/to/dsh-home`；有多个实例时再加 `--instance web`，不会替你猜选目标。完整配置见[英文说明](README.md#dsh-configuration)。

## 能做什么

- 按标题、ID、工作目录找已有会话，读取历史、工具结果、执行状态和待交互事项。
- 向明确指定的会话补充要求，保留 `requestId` 核对回执；取消当前执行后回读状态。
- 查询定时任务的计划、时区、状态、目标及投递历史，再沿目标会话检查实际结果。
- 使用事件游标分页；长文本明确标记截断并可按 `eventSeq`、`textOffset` 分段读完。

例如：“看看昨晚的任务跑了吗，读一下对应会话的结果。”“把这个补充要求发到那条会话，再核对接收情况。”

**接收成功不等于执行成功，定时投递记录也不等于业务完成。** 历史缺失或已清理时如实报告未知。原有审批继续由 dsh 处理，本插件不自动批准。首版不修改定时计划、不代答审批、不主动发送通知。

## 数据与安全

服务只监听本机回环地址，校验独立令牌及 Host/Origin。令牌由 dsh 凭据服务保存，连接文件写入 dsh 私有数据目录；仓库与日志不包含用户令牌。令牌持有者具有该实例的读取及已启用操作权限，不提供按企微群或其他聊天入口的独立权限隔离。设 `allowWrites: false` 可以在服务端禁止发送和取消。

不会自动重试写请求。网络断开后可能已接收，需用原请求 ID 查 `dsh_receipt` 与状态；不能因一次未查到就盲目重发。dsh 停止时工具不可用。

## 开发

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run check
```

原生集成验证使用安装应用内的真实 dsh 代码、独立数据目录及固定模型响应，不执行真实治理任务。详见[验证报告](docs/feasibility.md)。源码采用 MIT，第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

The 0.1.2 Codex adapter also works with an already-running 0.1.0 dsh server; no dsh restart is required for this manifest fix.
