#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""prepare_redraw_ref.py —— 重绘技能的参考图预处理（非破坏）。

流程（每张图）：
  1. EXIF 方向归一化（ImageOps.exif_transpose）
  2. 等比缩小到最长边 --edge（默认 280），LANCZOS
  3. 按朝向裁掉 --crop（默认 0.20 = 总共 20%，每边 10%）：
       横图（含正方形）→ 裁左右两侧；竖图 → 裁上下两侧
     输出变成"非标准比例"，避免模型照搬标准比例构图。
  4. 另存为新文件（绝不覆盖原图），打印 JSON 清单供后续提交步骤读取。

用法：
  python prepare_redraw_ref.py 图1.png 图2.jpg [--out DIR] [--edge 280]
                               [--crop 0.20] [--axis auto|sides|vertical]
                               [--manifest FILE]

依赖：Pillow（用 DSH 捆绑 Python 运行，见 SKILL.md）。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

try:
    _LANCZOS = Image.Resampling.LANCZOS
except AttributeError:  # Pillow < 9.1
    _LANCZOS = Image.LANCZOS  # type: ignore[attr-defined]


def _has_alpha(im: Image.Image) -> bool:
    return (
        im.mode in ("RGBA", "LA")
        or (im.mode == "P" and "transparency" in im.info)
    )


def _unique_path(dst_dir: Path, stem: str, ext: str) -> Path:
    """Avoid overwriting an earlier run's output in the same directory."""
    candidate = dst_dir / f"{stem}-redraw-ref.{ext}"
    if not candidate.exists():
        return candidate
    i = 2
    while True:
        candidate = dst_dir / f"{stem}-redraw-ref-{i}.{ext}"
        if not candidate.exists():
            return candidate
        i += 1


def prepare_one(src: Path, dst_dir: Path, edge: int, crop: float, axis: str) -> dict:
    """Prepare one reference image. Returns a JSON-serializable record."""
    rec: dict = {
        "src": str(src),
        "ok": False,
        "src_size": None,
        "resized_size": None,
        "final_size": None,
        "axis": None,
        "crop": crop,
        "edge": edge,
        "out": None,
        "error": None,
    }
    if not src.is_file():
        rec["error"] = f"输入文件不存在: {src}"
        return rec

    try:
        with Image.open(src) as raw:
            im = ImageOps.exif_transpose(raw)  # EXIF 方向归一化
            im.load()
            has_alpha = _has_alpha(im)
            src_size = im.size

            # 1. 等比缩小到最长边 edge（不放大）
            longest = max(src_size)
            if longest > edge:
                scale = edge / longest
                new_size = (
                    max(1, round(src_size[0] * scale)),
                    max(1, round(src_size[1] * scale)),
                )
                im = im.resize(new_size, _LANCZOS)
            resized_size = im.size

            # 2. 按朝向裁剪（auto: 横图/正方形裁两侧，竖图裁上下）
            w, h = im.size
            if axis == "sides":
                vertical = False
            elif axis == "vertical":
                vertical = True
            else:
                vertical = h > w  # 正方形按横图处理：裁两侧
            if vertical:
                keep_h = max(1, round(h * (1 - crop)))
                top = (h - keep_h) // 2
                box = (0, top, w, top + keep_h)
                axis_name = "vertical(裁上下)"
            else:
                keep_w = max(1, round(w * (1 - crop)))
                left = (w - keep_w) // 2
                box = (left, 0, left + keep_w, h)
                axis_name = "sides(裁两侧)"

            out_im = im.crop(box)
            final_size = out_im.size

            # 3. 另存新文件
            dst_dir.mkdir(parents=True, exist_ok=True)
            ext = "png" if has_alpha else "jpg"
            out_path = _unique_path(dst_dir, src.stem, ext)
            if has_alpha:
                out_im.convert("RGBA").save(out_path, "PNG")
            else:
                out_im.convert("RGB").save(out_path, "JPEG", quality=85, mozjpeg=True)

            rec.update(
                ok=True,
                src_size=list(src_size),
                resized_size=list(resized_size),
                final_size=list(final_size),
                axis=axis_name,
                out=str(out_path),
                ratio=round(final_size[0] / final_size[1], 4),
                has_alpha=has_alpha,
            )
    except Exception as exc:  # noqa: BLE001 - report and continue with other files
        rec["error"] = f"{type(exc).__name__}: {exc}"
    return rec


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="重绘参考图预处理：缩小→裁边→非标准比例")
    ap.add_argument("images", nargs="+", type=Path, help="输入图片路径（一张或多张）")
    ap.add_argument(
        "--out",
        type=Path,
        default=None,
        help="统一输出目录；省略时每张图输出到其所在目录下的 redraw-refs/",
    )
    ap.add_argument("--edge", type=int, default=280, help="缩小后的最长边（默认 280）")
    ap.add_argument(
        "--crop",
        type=float,
        default=0.20,
        help="被裁方向总共裁掉的比例（默认 0.20，每边 0.10）",
    )
    ap.add_argument(
        "--axis",
        choices=("auto", "sides", "vertical"),
        default="auto",
        help="裁剪方向：auto=横图裁两侧/竖图裁上下（默认），sides=强制裁两侧，vertical=强制裁上下",
    )
    ap.add_argument("--manifest", type=Path, default=None, help="可选：把 JSON 清单写入文件")
    args = ap.parse_args(argv)

    if not 0 < args.crop < 0.5:
        print(json.dumps({"ok": False, "error": "--crop 必须在 (0, 0.5) 之间"}, ensure_ascii=False))
        return 2
    if args.edge < 16:
        print(json.dumps({"ok": False, "error": "--edge 太小（至少 16）"}, ensure_ascii=False))
        return 2

    records: list[dict] = []
    for src in args.images:
        dst_dir = args.out if args.out is not None else src.parent / "redraw-refs"
        records.append(prepare_one(src, dst_dir, args.edge, args.crop, args.axis))

    result = {
        "ok": all(r["ok"] for r in records),
        "count": len(records),
        "images": records,
    }
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.manifest is not None:
        args.manifest.parent.mkdir(parents=True, exist_ok=True)
        args.manifest.write_text(text, encoding="utf-8")
    print(text)
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
