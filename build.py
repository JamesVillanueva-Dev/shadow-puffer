"""Builds index.html by inlining src/moves.js, src/shadow.js and src/core.js into src/page.html."""
from pathlib import Path

root = Path(__file__).parent
page = (root / "src/page.html").read_text()
out = page
for mark, name in (("/*MOVES*/", "moves.js"), ("/*SHADOW*/", "shadow.js"), ("/*CORE*/", "core.js")):
    assert mark in out, f"{mark} missing from src/page.html"
    out = out.replace(mark, (root / "src" / name).read_text().strip())
(root / "index.html").write_text(out)
print(f"Built index.html ({len(out.splitlines())} lines)")
