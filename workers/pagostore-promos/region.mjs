// The observed PagoStore region menu has separate language/country selectors
// and an explicit Save button. Confirm the selected region after saving.
export async function ensureRegion(page, timeout=5000) {
  const selected=page.getByRole('button',{name:/República Dominicana\s*ES/i});
  if(await selected.isVisible()) return;
  const header=page.getByRole('button',{name:/\b(?:ES|EN|PT)\s*$/i}).first();
  await header.click({timeout});
  const spanish=page.getByRole('button',{name:'ES',exact:true});
  await spanish.waitFor({state:'visible',timeout});
  await spanish.click({timeout});
  const country=page.getByRole('button',{name:/^(República Dominicana|Dominican Republic)$/i});
  await country.waitFor({state:'visible',timeout});
  await country.click({timeout});
  const save=page.getByRole('button',{name:/^(Save|Guardar)$/i});
  await save.waitFor({state:'visible',timeout});
  await save.click({timeout});
  await selected.waitFor({state:'visible',timeout});
}
