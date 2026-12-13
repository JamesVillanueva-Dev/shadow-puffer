"""Builds index.html by inlining src/moves.js and src/core.js into src/page.html."""
from pathlib import Path

root = Path(__file__).parent
page = (root / "src/page.html").read_text()
out = (page.replace("/*MOVES*/", (root / "src/moves.js").read_text().strip())
           .replace("/*CORE*/", (root / "src/core.js").read_text().strip()))
assert "/*CORE*/" not in out and "/*MOVES*/" not in out
(root / "index.html").write_text(out)
print(f"Built index.html ({len(out.splitlines())} lines)")
