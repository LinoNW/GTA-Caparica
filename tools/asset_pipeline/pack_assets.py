#!/usr/bin/env python3
"""Pipeline auxiliar de assets do GTA Caparica.

Inventaria scripts Lua e shaders HLSL, calcula hashes SHA-256 e valida/gera
um manifesto JSON para empacotamento e controlo de integridade.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


ASSET_GROUPS = {
    "scripts": ("scripts", (".lua",)),
    "shaders": ("shaders", (".hlsl", ".hlsli")),
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def collect_manifest(repo_root: Path) -> dict:
    entries: list[dict] = []
    for group_name, (rel_dir, extensions) in ASSET_GROUPS.items():
        base_dir = repo_root / rel_dir
        if not base_dir.exists():
            continue
        for file_path in sorted(base_dir.rglob("*")):
            if file_path.is_file() and file_path.suffix.lower() in extensions:
                entries.append(
                    {
                        "group": group_name,
                        "path": file_path.relative_to(repo_root).as_posix(),
                        "bytes": file_path.stat().st_size,
                        "sha256": sha256_file(file_path),
                    }
                )
    return {
        "project": "GTA Caparica",
        "asset_count": len(entries),
        "assets": entries,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida e empacota o manifesto de assets.")
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parents[2],
        help="Raiz do repositório (por defeito detetada automaticamente).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("build/asset_manifest.json"),
        help="Caminho do manifesto JSON de saída.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Imprime resumo do manifesto sem gravar ficheiros no disco.",
    )
    args = parser.parse_args()

    manifest = collect_manifest(args.root)
    if args.dry_run:
        print(
            f"[AssetPipeline] Dry-run OK: {manifest['asset_count']} ficheiros encontrados "
            f"(scripts e shaders)."
        )
        for item in manifest["assets"]:
            print(f"  - [{item['group']}] {item['path']} ({item['bytes']} B)")
        return 0

    out_path = args.root / args.output
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[AssetPipeline] Manifesto gravado em {out_path} ({manifest['asset_count']} ficheiros).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
