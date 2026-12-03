"""Kopplar förrådets prissatta artiklar till publicerade fakturarader."""

from typing import Any


def connect_inventory_history(inventory: dict[str, Any], invoices: dict[str, Any]) -> dict[str, Any]:
    invoices_by_supplier: dict[str, list[dict[str, Any]]] = {}
    for invoice in invoices.values():
        invoices_by_supplier.setdefault(invoice["supplier"], []).append(invoice)

    inventory_rows = []
    for row in inventory["rows"]:
        price = row.get("price")
        if not price:
            inventory_rows.append(row)
            continue
        article = price["article"].casefold()
        description_prefix = price.get("description_prefix", "").casefold()
        history = []
        for invoice in invoices_by_supplier.get(price["supplier"], []):
            for line in invoice["lines"]:
                article_no = line.get("article_no", "").casefold()
                description = line["desc"]
                matches_sku = article_no == article or (
                    not article_no and description_prefix and description.casefold().startswith(description_prefix)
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
