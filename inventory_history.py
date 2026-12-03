"""Kopplar förrådsrader till tidigare köp utan att ändra inventeringspriset."""

from typing import Any


def connect_inventory_history(inventory: dict[str, Any], invoices: dict[str, Any]) -> dict[str, Any]:
    inventory_rows = []
    for row in inventory["rows"]:
        price = row.get("price")
        sources = [*(row.get("history_sources") or []), *([price] if price else [])]
        if not sources:
            inventory_rows.append(row)
            continue

        articles_by_supplier: dict[str, set[str]] = {}
        prefixes_by_supplier: dict[str, list[tuple[str, bool]]] = {}
        for source in sources:
            supplier = source["supplier"]
            article = source.get("article", "").casefold()
            prefix = source.get("description_prefix", "").casefold()
            if article:
                articles_by_supplier.setdefault(supplier, set()).add(article)
            if prefix:
                prefixes_by_supplier.setdefault(supplier, []).append((prefix, bool(article)))

        history = []
        for invoice in invoices.values():
            supplier = invoice["supplier"]
            articles = articles_by_supplier.get(supplier, ())
            prefixes = prefixes_by_supplier.get(supplier, ())
            if not articles and not prefixes:
                continue
            for line in invoice["lines"]:
                article_no = line.get("article_no", "").casefold()
                description = line["desc"]
                matches_sku = article_no in articles or any(
                    (not fallback_only or not article_no) and description.casefold().startswith(prefix)
                    for prefix, fallback_only in prefixes
                )
                if not matches_sku or line["total_net"] <= 0:
                    continue
                history.append({
                    "doc_id": invoice["doc_id"], "line_id": line["line_id"],
                    "date": invoice["date"], "supplier": invoice["supplier"],
                    "artikel": description, "forp": line["qty_str"],
                    "qty": line["norm_qty"], "unit": line["unit"],
                    "price_net": line["unit_net"], "price_gross": line["unit_gross"],
                    "line_net": line["total_net"], "line_gross": line["total_gross"],
                })
        history.sort(key=lambda line: (line["date"], line["line_id"]), reverse=True)
        inventory_rows.append({**row, "history": history})
    return {**inventory, "rows": inventory_rows}
