# PKAOCR 从源码构建

下载完整的项目源码。安装 [Node.js 24 LTS（含 npm）](https://nodejs.org/en/download/archive/v24) 和 [uv](https://docs.astral.sh/uv/getting-started/installation/)。首次构建需要联网。

## macOS 和 Linux

Linux 使用带桌面环境的系统。Ubuntu 24.04 如缺少 OpenCV 所需的系统库，先运行 `sudo apt install libgl1 libglib2.0-0t64`。

打开终端，进入含有 `pyproject.toml` 的项目根目录，逐行运行。最后一条命令会打开 PKAOCR。

```bash
uv sync --locked --python 3.12
uv run --offline --locked pyocrpka --prepare-models
cd frontend
npm ci
npm run build
npm start -- --skipBuild
```

## Windows

使用 64 位 Windows 和 PowerShell，安装 [Microsoft Visual C++ x64 运行库](https://aka.ms/vc14/vc_redist.x64.exe)。

进入含有 `pyproject.toml` 的项目根目录，逐行运行。最后一条命令会打开 PKAOCR。

```powershell
uv sync --locked --python 3.12
uv run --offline --locked pyocrpka --prepare-models
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd start -- --skipBuild
```
