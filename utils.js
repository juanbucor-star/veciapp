/* utils.js */ 
export function formatDbDate(dateInput){ try{ const d = dateInput instanceof Date? dateInput: new Date(dateInput); if(isNaN(d)) return "Fecha inválida"; return d.toLocaleDateString("es-AR",{year:"numeric",month:"short",day:"numeric"});} catch(e){ return "Fecha desconocida";}} 
