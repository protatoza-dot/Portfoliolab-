"""
Seed the web app's translations from the Streamlit app's TRANSLATIONS dict (read with ast, no Streamlit import).
Writes frontend/src/i18n/en.json and th.json. After the first export the web app owns those files.
Usage: py -I export_i18n.py <app.py> <frontend/src/i18n>
"""
import ast
import json
import os
import sys


def main() -> None:
    app_path, out_dir = sys.argv[1], sys.argv[2]
    tree = ast.parse(open(app_path, encoding="utf-8").read())
    node = next(
        n for n in tree.body
        if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "TRANSLATIONS" for t in n.targets)
    )
    table = ast.literal_eval(node.value)
    os.makedirs(out_dir, exist_ok=True)
    for idx, lang in enumerate(("en", "th")):
        data = {k: v[idx] for k, v in table.items()}
        with open(os.path.join(out_dir, f"{lang}.json"), "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=1)
    print(f"exported {len(table)} keys")


if __name__ == "__main__":
    main()
