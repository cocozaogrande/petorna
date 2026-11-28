const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

document.querySelectorAll('[data-split]').forEach((element) => {
  const nodes = [...element.childNodes];
  element.innerHTML = '';
  let wordIndex = 0;
  nodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      node.textContent.split(/(\s+)/).forEach((piece) => {
        if (!piece) return;
        if (/\s+/.test(piece)) element.append(piece);
        else {
          const span = document.createElement('span');
          span.className = 'split-word';
          span.textContent = piece;
          span.style.transitionDelay = `${wordIndex++ * 65}ms`;
          element.append(span);
        }
      });
    } else {
      const wrapper = node.cloneNode(false);
      node.textContent.split(/(\s+)/).forEach((piece) => {
        if (!piece) return;
        if (/\s+/.test(piece)) wrapper.append(piece);
        else {
          const span = document.createElement('span');
          span.className = 'split-word';
          span.textContent = piece;
          span.style.transitionDelay = `${wordIndex++ * 65}ms`;
          wrapper.append(span);
        }
      });
      element.append(wrapper);
    }
  });
  requestAnimationFrame(() => element.classList.add('ready'));
});

const revealObserver = new IntersectionObserver((entries, observer) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    const delay = Number(entry.target.dataset.delay || 0);
    setTimeout(() => entry.target.classList.add('in-view'), reducedMotion ? 0 : delay);
    observer.unobserve(entry.target);
  });
}, { threshold: 0.12, rootMargin: '0px 0px -7% 0px' });

document.querySelectorAll('[data-reveal], .cycle-rail, .dashboard-stage').forEach((element) => revealObserver.observe(element));

const counterObserver = new IntersectionObserver((entries, observer) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    const target = Number(entry.target.dataset.counter);
    if (reducedMotion) entry.target.textContent = target;
    else {
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min((now - start) / 900, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        entry.target.textContent = Math.round(target * eased).toString().padStart(2, '0');
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    observer.unobserve(entry.target);
  });
}, { threshold: 0.5 });
document.querySelectorAll('[data-counter]').forEach((counter) => counterObserver.observe(counter));

const progressBar = document.querySelector('.scroll-progress span');
const onScroll = () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  const progress = max > 0 ? scrollY / max : 0;
  if (progressBar) progressBar.style.transform = `scaleX(${progress})`;
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();

document.querySelectorAll('.faq-item button').forEach((button) => {
  button.addEventListener('click', () => {
    const item = button.closest('.faq-item');
    const wasOpen = item.classList.contains('open');
    document.querySelectorAll('.faq-item.open').forEach((openItem) => {
      openItem.classList.remove('open');
      openItem.querySelector('button').setAttribute('aria-expanded', 'false');
    });
    if (!wasOpen) {
      item.classList.add('open');
      button.setAttribute('aria-expanded', 'true');
    }
  });
});

const toneMessages = {
  warm: 'Oi, Júlia! Tudo bem? Já faz um tempinho desde o último banho da Mel. Quer que eu veja um horário bom para ela esta semana?',
  short: 'Oi, Júlia! Está chegando a hora do banho da Mel. Quer reservar um horário esta semana?',
  pro: 'Olá, Júlia. O intervalo habitual desde o último banho da Mel está se completando. Posso verificar os horários disponíveis para esta semana?'
};
document.querySelectorAll('.tone-switcher button').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.tone-switcher button').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    const message = document.querySelector('#demo-message');
    message.classList.add('changing');
    setTimeout(() => {
      message.textContent = toneMessages[button.dataset.tone];
      message.classList.remove('changing');
    }, reducedMotion ? 0 : 210);
  });
});

const menuButton = document.querySelector('.menu-button');
const mobileMenu = document.querySelector('.mobile-menu');
const closeMenu = () => {
  mobileMenu?.classList.remove('open');
  document.body.classList.remove('menu-open');
  menuButton?.setAttribute('aria-expanded', 'false');
  mobileMenu?.setAttribute('aria-hidden', 'true');
};
menuButton?.addEventListener('click', () => {
  const open = !mobileMenu.classList.contains('open');
  mobileMenu.classList.toggle('open', open);
  document.body.classList.toggle('menu-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  mobileMenu.setAttribute('aria-hidden', String(!open));
});
mobileMenu?.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', () => {
    const target = document.querySelector(link.getAttribute('href'));
    if (target) target.setAttribute('tabindex', '-1');
  });
});
