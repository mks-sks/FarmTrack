// Accessible chart markup; all displayed values correspond to server aggregates.
const fmtMoney=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const fmtNum=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2});
export const money=paise=>fmtMoney.format(Number(paise||0)/100);
export const number=n=>fmtNum.format(Number(n||0));
export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const titleCase=s=>String(s).charAt(0).toUpperCase()+String(s).slice(1);
export function metrics(s,{includeLands=true}={}){
  const cards=[
    ...(includeLands?[['Land area',number(s.area)+' ha',s.land_count+' registered '+(s.land_count===1?'field':'fields'),'neutral']]:[]),
    ['Income',money(s.income),'Recorded earnings','income'],
    ['Expenses',money(s.expense),'Recorded costs','expense'],
    ['Net profit',money(s.net),s.net<0?'Net loss':'Income minus expenses',s.net<0?'expense':'income']
  ];
  return '<div class="metrics">'+cards.map(c=>'<article class="metric"><span>'+c[0]+'</span><strong class="'+c[3]+'">'+c[1]+'</strong><small>'+c[2]+'</small></article>').join('')+'</div>';
}
export function monthlyChart(rows){
  const months=rows.slice(-12),max=Math.max(1,...months.flatMap(m=>[m.income,m.expense]));
  if(!months.length)return '<div class="empty">No records yet. Log income or expenses to see the monthly comparison.</div>';
  return '<div class="chart-legend"><span class="legend income">Income</span><span class="legend expense">Expenses</span></div><div class="chart-rows">'+months.map(m=>{
    const label=m.month;
    return '<div class="month-row"><b>'+escapeHtml(label)+'</b><div class="bar-pair"><div><progress class="income-bar" max="'+max+'" value="'+m.income+'" aria-label="'+escapeHtml(label)+' income"></progress><span>'+money(m.income)+'</span></div><div><progress class="expense-bar" max="'+max+'" value="'+m.expense+'" aria-label="'+escapeHtml(label)+' expense"></progress><span>'+money(m.expense)+'</span></div></div></div>';
  }).join('')+'</div>';
}
export function breakdown(rows){
  const total=rows.reduce((sum,r)=>sum+r.amount,0);
  if(!total)return '<div class="empty">No expenses in this period.</div>';
  return '<div class="chart-rows">'+rows.map(r=>'<div class="breakdown-row"><div><strong>'+escapeHtml(r.category)+'</strong><span>'+money(r.amount)+' · '+Math.round(r.amount/total*100)+'%</span></div><progress class="expense-bar" max="'+total+'" value="'+r.amount+'" aria-label="'+escapeHtml(r.category)+' share of expenses"></progress></div>').join('')+'</div>';
}
export function landProfit(rows){
  if(!rows.length)return '<div class="empty">No matching financial or activity records.</div>';
  return '<div class="table-wrap"><table><thead><tr><th>Land / crop</th><th class="numeric">Income</th><th class="numeric">Expenses</th><th class="numeric">Net</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><strong>'+escapeHtml(r.name)+'</strong><small>'+escapeHtml(r.crop)+'</small></td><td class="numeric">'+money(r.income)+'</td><td class="numeric">'+money(r.expense)+'</td><td class="numeric '+(r.income>=r.expense?'income':'expense')+'">'+money(r.income-r.expense)+'</td></tr>').join('')+'</tbody></table></div>';
}
export function entryTable(rows,editable=false){
  if(!rows.length)return '<div class="empty">No matching records. '+(editable?'Add a new record above or adjust the filters.':'Start by logging a field activity, expense or income.')+'</div>';
  return '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Land</th><th>Type / category</th><th>Description</th><th class="numeric">Amount</th>'+(editable?'<th>Actions</th>':'')+'</tr></thead><tbody>'+rows.map(r=>'<tr><td>'+escapeHtml(r.date)+'</td><td><strong>'+escapeHtml(r.land_name)+'</strong><small>'+escapeHtml(r.crop)+'</small></td><td><span class="pill '+escapeHtml(r.kind)+'">'+titleCase(r.kind)+'</span><small>'+escapeHtml(r.category)+'</small></td><td class="note">'+escapeHtml(r.note||'—')+'</td><td class="numeric '+escapeHtml(r.kind)+'">'+(r.kind==='activity'?'—':money(r.amount_paise))+'</td>'+(editable?'<td><div class="row-actions"><button type="button" class="text-button" data-entry-edit="'+r.id+'" aria-label="Edit '+escapeHtml(r.category)+'">Edit</button><button type="button" class="text-button danger" data-entry-delete="'+r.id+'" aria-label="Delete '+escapeHtml(r.category)+'">Delete</button></div></td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
