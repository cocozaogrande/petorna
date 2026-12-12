const page = document.body.dataset.authPage;
const form = document.querySelector('.auth-form');
const message = document.querySelector('.form-message');

requestAnimationFrame(() => document.querySelector('.auth-card')?.classList.add('in-view'));

document.querySelectorAll('.password-toggle').forEach((button) => {
  button.addEventListener('click', () => {
    const input = button.parentElement.querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    button.textContent = show ? '◎' : '◉';
  });
});

const password = document.querySelector('#password');
password?.addEventListener('input', () => {
  const score = [password.value.length >= 8, /[A-Z]/.test(password.value), /[0-9]/.test(password.value), /[^A-Za-z0-9]/.test(password.value)].filter(Boolean).length;
  document.querySelectorAll('.password-hint span').forEach((bar, index) => bar.classList.toggle('on', index < score));
});

const showError = (input, text) => {
  input.classList.toggle('invalid', Boolean(text));
  input.closest('.field')?.querySelector('.field-error')?.replaceChildren(document.createTextNode(text || ''));
};

const validate = () => {
  let valid = true;
  form.querySelectorAll('input[required]').forEach((input) => {
    let error = '';
    if (input.type === 'checkbox' && !input.checked) error = 'Confirme para continuar.';
    else if (!input.value.trim()) error = 'Este campo é obrigatório.';
    else if (input.type === 'email' && !/^\S+@\S+\.\S+$/.test(input.value)) error = 'Digite um e-mail válido.';
    else if (input.name === 'password' && input.value.length < 8) error = 'Use pelo menos 8 caracteres.';
    if (input.type !== 'checkbox') showError(input, error);
    if (error) valid = false;
  });
  return valid;
};

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.className = 'form-message';
  if (!validate()) return;
  const button = form.querySelector('button[type=submit]');
  button.classList.add('loading');
  button.disabled = true;
  const data = Object.fromEntries(new FormData(form).entries());
  delete data.terms;
  try {
    const endpoint=page==='register'?'/api/auth/register':'/api/auth/login';
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(page==='register'?{...data,establishmentName:data.businessName}:data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Não foi possível continuar.');
    message.textContent = page === 'register' ? 'Conta criada. Preparando seu painel…' : 'Entrada confirmada. Abrindo seu painel…';
    message.className = 'form-message success show';
    setTimeout(() => location.href = page === 'register' ? '/app?planos=1' : '/app', 550);
  } catch (error) {
    message.textContent = error.message;
    message.className = 'form-message error show';
  } finally {
    button.classList.remove('loading');
    button.disabled = false;
  }
});
