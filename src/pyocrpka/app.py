"""命令行提供模型准备和 Electron 本地后台入口。"""
import argparse

from .models import AppError


def main():
    parser = argparse.ArgumentParser(description="PKAOCR 本地发票识别与报销材料整理")
    commands = parser.add_mutually_exclusive_group()
    commands.add_argument("--prepare-models", action="store_true", help="从已安装依赖中准备本地 OCR 模型（不联网）")
    commands.add_argument("--bridge", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.bridge:
        from .bridge import serve
        return serve()
    if args.prepare_models:
        from .ocr import LocalOCR, prepare_models
        try:
            paths = prepare_models()
            LocalOCR()._load()
        except AppError as error:
            parser.exit(1, f"模型准备失败：{error}\n")
        print(f"已准备并加载 {len(paths)} 个本地 CPU OCR 模型，可离线使用。")
        return
    parser.print_help()
