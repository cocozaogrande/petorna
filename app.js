const $ = (selector) => document.querySelector(selector);
const toast = (text) => { const el = $('.app-toast'); el.textContent = text; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };
const api = async (path, options = {}) => {
  const response = await fetch(path, { headers:{ 'Content-Type':'application/json', ...(options.headers || {}) }, ...options });
  if (response.status === 401) { location.href = '/login'; throw new Error('Sessão expirada.'); }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir.');
  return data;
};
const formatDate = (date) => new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit', month:'short', year:'numeric' }).format(new Date(`${date}T12:00:00`));
const render = async () => {
  const [{ user, establishment }, dashboard] = await Promise.all([api('/api/auth/me'), api('/api/dashboard')]);
  $('#user-name').textContent = user.name; $('#business-name').textContent = establishment.name;
  $('#current-date').textContent = new Intl.DateTimeFormat('pt-BR',{ timeZone:'America/Sao_Paulo', dateStyle:'full' }).format(new Date()).toUpperCase();
  $('#stat-pets').textContent = dashboard.stats.pets; $('#stat-soon').textContent = dashboard.stats.dueSoon; $('#stat-overdue').textContent = dashboard.stats.overdue; $('#stat-services').textContent = dashboard.stats.services;
  const list = $('#opportunity-list');
  list.innerHTML = dashboard.opportunities.length ? dashboard.opportunities.map((pet) => `<div class="app-list-row"><span class="pet-avatar">${pet.name.charAt(0).toUpperCase()}</span><div><strong>${pet.name}</strong><small>${pet.tutorName} · retorno em ${formatDate(pet.nextReturnDate)}</small></div><span class="status ${pet.nextReturnDate < dashboard.today ? 'status-soon' : 'status-now'}">${pet.nextReturnDate < dashboard.today ? 'em atraso' : 'se aproxima'}</span></div>`).join('') : '<div class="empty-state"><span>✦</span><h3>Ainda não há retornos calculados.</h3><p>Cadastre um pet e depois registre um serviço concluído.</p></div>';
  const select = $('#service-pet'); const selected = select.value;
  select.innerHTML = '<option value="">Selecione o pet</option>' + dashboard.pets.map((pet) => `<option value="${pet.id}">${pet.name} · ${pet.tutorName}</option>`).join('');
  if (dashboard.pets.some((pet) => pet.id === selected)) select.value = selected;
  document.querySelector('input[name=date]').value ||= dashboard.today;
};
$('#pet-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = event.currentTarget; try { await api('/api/pets',{ method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form))) }); form.reset(); form.returnDays.value=30; toast('Pet salvo com sucesso.'); await render(); } catch(error){ toast(error.message); } });
$('#service-form').addEventListener('submit', async (event) => { event.preventDefault(); const form=event.currentTarget; try { await api('/api/services',{ method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form))) }); toast('Serviço registrado e novo ciclo iniciado.'); await render(); } catch(error){ toast(error.message); } });
$('#focus-pet').addEventListener('click',() => $('#pet-form input').focus());
$('#logout').addEventListener('click',async()=>{ await api('/api/auth/logout',{method:'POST'}); location.href='/'; });
render().catch((error)=>toast(error.message));
