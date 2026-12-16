from base64 import b64encode
import json
from pathlib import Path

root = Path(__file__).resolve().parent
src = root / "src"
catalog = json.loads((src / "catalogo.json").read_text(encoding="utf-8"))
asset = b64encode((src / "logo.png").read_bytes()).decode("ascii")
script = (src / "app.js").read_text(encoding="utf-8")
html = (src / "index.html").read_text(encoding="utf-8")
html = html.replace("__LOGO__", "data:image/png;base64," + asset)
html = html.replace("/* STYLES */", (src / "styles.css").read_text(encoding="utf-8"))
html = html.replace("/* CATALOG */", "const CATALOG = " + json.dumps(catalog, ensure_ascii=False).replace("<", "\\u003c") + ";")
html = html.replace("/* DOMAIN */", (src / "domain.js").read_text(encoding="utf-8"))
html = html.replace("/* SCRIPT */", script)
out = root / "Portal Notarial.html"
out.write_text(html, encoding="utf-8")
print(out)
