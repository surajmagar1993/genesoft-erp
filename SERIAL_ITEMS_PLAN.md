# Serial items plan (owner request 2026-12-16)

**Goal:** one item per model (for example "ThinkPad E14 Gen 5", model TP-E14-G5) with its serial numbers listed under it, instead of one item per serial. Stock can be adjusted from the item's own page, by serial for serial items.

## Owner decisions (2026-12-16)

- **Existing duplicates are merged:** items that share a model number become one item with all their serials. Rental units, invoice and bill lines, stock and stock history move to it, and the extra items are removed. A dry run comes first.
- **A serial for every unit:** for an item with serials, stock in, stock out, sales invoices and rentals must name the serial(s). The item's stock is always the number of its serials in stock.
- **A rented unit can be sold to the customer:** the unit leaves the rental (its hire closes, like a return, with no fee), and a separate sales invoice is made for that item and serial.
- **Adjust stock from the Items page, by serial, and for items that aren't stock goods today.**

## Today (checked 2026-12-16)

- `products.serial_no` holds one serial per item. Fixo has 20 items for TP-E14-G5 (PF4X2101–PF4X2120), with 1 in stock between them; 29 rental units, 21 made from items (19 rented, 8 available, 2 in maintenance).
- `product_serials` (model `ProductSerial`, status `AVAILABLE / ALLOCATED / SOLD / DEFECTIVE / MAINTENANCE / RETURNED`, warehouse, unique per item) exists but is empty; it belongs to the switched-off Inventory → Batch & serial tab.
- Rental invoices already group items by model number when picking serials (`src/lib/rental-invoices.ts`); rental units (`rental_assets`) keep their own `serial_number` and `product_id`.
- Inventory → Adjust stock works for every goods item (type PRODUCT) into a warehouse; services aren't listed, and invoices move stock for goods only (`src/lib/stock.ts`).
- 16 tables point to an item (invoice, bill, credit note, PO, vendor credit, challan, price list, recurring lines, stock, warehouse stock, rental units, serials, batches, BOM, work orders, RFQ).

## Steps

0. **Rules and model.** *Done 2026-12-16 (migration 35, `src/lib/serials.ts` + tests):* `products.tracks_serials`; a serial is unique in the business (`product_serials_tenant_serial_key`, and ignoring case in code); stock = serials AVAILABLE, MAINTENANCE or RETURNED (`ON_HAND`); every status change goes through `serialMove(serial, current, event)` (STOCK_IN, WRITE_OFF, RESTORE, MAINTENANCE, SELL, UNSELL, RENT_OUT, RENT_BACK, SELL_RENTED); `newSerialProblems` checks a list before saving. Planned: An item "has serials" when it has `product_serials` rows (or is marked so on the item form). `product_serials` becomes the one serial register (used by Items, Inventory and rentals; Batch & serial stays switched off). Pure rules in `src/lib/serials.ts` (status changes, count = stock, duplicate checks), with tests. Migration if a flag or a link from a serial to its rental unit is needed.
1. **Serials on the item page.** *Done 2026-12-16 with Step 2:* `src/lib/serial-stock.ts` (every change recounts stock from the serials and records a movement per warehouse), actions in `src/app/actions/serials.ts` (Sales or Inventory access), section on the item page (`item-stock.tsx`), "Track serial numbers" on the new-item form; switching on for an item with stock asks a serial for each unit per warehouse. Planned: Items → item → Serials: list (serial, status, warehouse, rental/invoice it's on), add by typing, scanning or pasting a list, edit notes, mark defective. Item form: "Track serial numbers".
2. **Adjust stock from the item page.** *Done 2026-12-16:* quantity items get Adjust stock (add, remove, set counted quantity; a count of 0 is allowed now); serial items get Stock in, Write off (reason kept on the serial), maintenance, move to warehouse and back in stock; quantity adjust and transfer refuse serial items. Planned: Same dialog as Inventory. For serial items: stock in = enter the new serials (one unit each), stock out = tick the serials leaving (reason: damaged, lost, used, correction). Every change is a stock movement with the serials in its reference, and audited.
3. **Items that aren't stock goods.** Inventory and Adjust stock list every item; an item saved as a service can be switched to tracking stock (it becomes goods), since stock only moves for goods. *To confirm with the owner when we get here: whether "services" means switching their type, or truly adjusting stock on services.*
4. **Sales invoices pick serials.** A line for a serial item asks for its serials (scan or tick; quantity = serials). Issuing marks them SOLD with the invoice; cancel, delete or a credit note with restock puts them back. Printed as `S/N: …` under the line, like rentals.
5. **Sell a rented unit.** On the rental invoice's units card and Units on rent: "Sell to customer" for chosen units → closes those hires on the chosen day (no fee, no credit), retires the rental unit, marks the serial SOLD, and opens a new sales invoice draft for the item with that serial (price typed by the user). Stock: the unit doesn't come back into stock; it leaves as sold.
6. **Rentals use the register.** Rental invoices pick serials from `product_serials` (rental units keep their serial and point to it); the old "items sharing a model number" path stays only until the merge is done, then is removed.
7. **Merge tool.** `scripts/merge-model-items.mts` (dry run unless `--write`, per business): for each model number with several items → one item (name, price, tax from the oldest; differences listed), each old `serial_no` becomes a `product_serials` row with the right status (rented → ALLOCATED, sold → SOLD, else AVAILABLE in its warehouse), all 16 tables repointed, stock re-added per warehouse, old items deleted; one transaction per model, audited. Run on Fixo first.
8. **Checks.** Integration tests (adjust by serial, invoice → SOLD → cancel → back, sell a rented unit, merge keeps totals and history), browser check, docs (CLAUDE.md, REMAINING_TASKS.md).

## Not in this plan

- Batch numbers and expiry (Batch & serial stays off).
- Warranty tracking beyond the existing `warranty_months` field.
