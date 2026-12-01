# PKAOCR Electron 前端

先在仓库根目录运行 `uv sync --locked` 和 `uv run --offline --locked pyocrpka --prepare-models`，再进入 `frontend/`：

```bash
npm ci
npm run dev
```

报销工作台调用本地 Python 执行识别和生成，EmailIO 通过 Python 发送 ZIP。默认输出在仓库根目录的 `out/`，前端构建产物在 `frontend/out/`。测试可从启动环境指定绝对路径 `PKAOCR_OUTPUT_DIR`。

```bash
npm run lint
npm run typecheck
npm run build
```

页面位于 `src/renderer/src/pages/`，界面主题位于 `src/renderer/src/assets/main.css`。Python 调用和进程管理位于 `src/main/` 与 `src/preload/`。修改后台、主进程或 preload 后，重启 Electron。实际请求、响应与验收方法见 [接口文档](docs/接口文档.md)。
