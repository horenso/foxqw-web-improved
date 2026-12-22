"""Bundle the same static client with a loopback-only server."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

client = Path(__file__).resolve().parent
dist = client / "dist"
archive = dist / "fox-local.zip"
with ZipFile(archive, "w", compression=ZIP_DEFLATED) as bundle:
    for asset in sorted(dist.rglob("*")):
        if asset.is_file() and asset != archive:
            bundle.write(asset, asset.relative_to(dist))
    bundle.write(client / "start.py", "start.py")
