/**
 * RFC 4180 CSV. Cells that a spreadsheet would read as a formula (=, +, -,
 * @, tab, CR) are prefixed with a quote so an export can't run anything.
 */
export function toCsv(rows: Array<Array<string | number>>): string {
  const cell = (raw: string | number) => {
    let v = String(raw ?? '');
    if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = `'${v}`;
    return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  // A BOM so Excel opens ₹ and names in other scripts correctly.
  return (
    '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
  );
}
