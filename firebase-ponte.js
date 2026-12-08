/* LURAG Gestão · ponte com o Firebase
   Faz o login (e-mail, senha e código do Google Authenticator) e entrega ao app
   o banco de dados, as fotos e os dados de quem está logado. */

const V = '10.14.1';
const CFG = window.LURAG_FIREBASE || {};
const APP_NOME = 'LURAG Gestão';

async function carregarFirebase() {
  if (window.__FAKE_FB) return window.__FAKE_FB;        // usado só nos testes
  const [app, auth, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  return { ...app, ...auth, ...fs };
}

/* ---------- tela de login ---------- */
const css = `
#login{position:fixed;inset:0;z-index:80;display:grid;place-items:center;padding:24px 16px;background:var(--bg,#f5f3f0);overflow:auto}
#login[hidden]{display:none}
#login .lg-card{width:100%;max-width:400px;background:var(--surface,#fff);border:1px solid var(--line,#e5e0da);border-radius:20px;padding:28px 22px;display:flex;flex-direction:column;gap:14px}
#login .lg-logo{align-self:center;height:62px;width:auto;padding:10px 18px;border-radius:14px;background:#2b2724}
#login h1{margin:4px 0 0;font-size:21px;font-weight:700;text-align:center}
#login p{margin:0;color:var(--ink-2,#5c544c);font-size:14.5px;text-align:center}
#login .lg-f{display:flex;flex-direction:column;gap:6px;text-align:left}
#login .lg-f label{font-size:13px;font-weight:600;color:var(--ink-2,#5c544c)}
#login .btn{width:100%;min-height:48px}
#login .lg-link{background:none;border:0;color:var(--accent-ink,#9a5b00);font-weight:600;cursor:pointer;padding:6px;font-size:14px}
#login .lg-err{color:var(--bad,#b3362b);font-size:14px;text-align:center;min-height:1em}
#login .lg-code{font-size:26px;letter-spacing:.35em;text-align:center;font-variant-numeric:tabular-nums}
#login .lg-qr{align-self:center;padding:10px;background:#fff;border-radius:12px;border:1px solid var(--line,#e5e0da)}
#login .lg-key{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all;background:var(--surface-2,#f1ede8);padding:10px 12px;border-radius:10px;text-align:center}
#login ol{margin:0;padding-left:20px;color:var(--ink-2,#5c544c);font-size:14px;display:flex;flex-direction:column;gap:6px}
img[src^="/_blob/"]{visibility:hidden}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
const tela = document.createElement('div'); tela.id = 'login'; document.body.appendChild(tela);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const logo = () => { const i = document.querySelector('.rail-logo img'); return i ? `<img class="lg-logo" src="${i.src}" alt="LURAG">` : ''; };
function mostrar(html) { tela.hidden = false; tela.innerHTML = `<form class="lg-card" novalidate>${logo()}${html}<p class="lg-err" role="alert"></p></form>`; return tela.querySelector('form'); }
const erro = (f, m) => { f.querySelector('.lg-err').textContent = m; };
const ERROS = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.', 'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  'auth/user-disabled': 'Esta conta foi desativada.', 'auth/invalid-verification-code': 'Código incorreto. Confira no Google Authenticator.',
  'auth/missing-code': 'Digite o código de 6 dígitos.', 'auth/network-request-failed': 'Sem conexão com a internet.',
  'auth/operation-not-allowed': 'A verificação em 2 etapas ainda não foi ativada no Firebase. Veja o passo 5 do guia.',
  'auth/unverified-email': 'Confirme o seu e-mail antes de continuar.', 'auth/requires-recent-login': 'Por segurança, saia e entre de novo para continuar.',
};
const msgErro = e => ERROS[e && e.code] || (e && e.message) || 'Algo deu errado. Tente de novo.';

(async function iniciar() {
  if (!CFG.apiKey || String(CFG.apiKey).includes('COLE')) {
    mostrar(`<h1>Falta configurar</h1><p>Cole a configuração do Firebase no arquivo <b>firebase-config.js</b> (passo 3 do guia).</p>`);
    return;
  }
  let fb;
  try { fb = await carregarFirebase(); }
  catch (e) { console.error(e); mostrar(`<h1>Sem conexão</h1><p>Não foi possível carregar o sistema de login. Verifique a internet e recarregue a página.</p>`); return; }

  const app = fb.initializeApp(CFG);
  const auth = fb.getAuth(app);
  const db = fb.initializeFirestore(app, { ignoreUndefinedProperties: true });
  let liberado = false;

  /* ----- passo 1: e-mail e senha ----- */
  function telaEntrar(aviso = '') {
    const f = mostrar(`<h1>Entrar</h1>${aviso ? `<p>${aviso}</p>` : '<p>Acesso exclusivo da equipe.</p>'}
      <div class="lg-f"><label for="lg-email">E-mail</label><input class="input" id="lg-email" type="email" autocomplete="username" required></div>
      <div class="lg-f"><label for="lg-senha">Senha</label><input class="input" id="lg-senha" type="password" autocomplete="current-password" required></div>
      <button class="btn primary" type="submit">Entrar</button>
      <button class="lg-link" type="button" id="lg-esqueci">Esqueci minha senha</button>`);
    f.querySelector('#lg-email').focus();
    f.onsubmit = async ev => {
      ev.preventDefault();
      const email = f.querySelector('#lg-email').value.trim(), senha = f.querySelector('#lg-senha').value;
      if (!email || !senha) return erro(f, 'Preencha o e-mail e a senha.');
      const b = f.querySelector('[type=submit]'); b.disabled = true; erro(f, '');
      try { await fb.signInWithEmailAndPassword(auth, email, senha); }
      catch (e) {
        if (e && e.code === 'auth/multi-factor-auth-required') return telaCodigo(fb.getMultiFactorResolver(auth, e));
        erro(f, msgErro(e)); b.disabled = false;
      }
    };
    f.querySelector('#lg-esqueci').onclick = async () => {
      const email = f.querySelector('#lg-email').value.trim();
      if (!email) return erro(f, 'Digite o seu e-mail acima e toque de novo em "Esqueci minha senha".');
      try { await fb.sendPasswordResetEmail(auth, email); erro(f, ''); telaEntrar('Se o e-mail estiver cadastrado, enviamos um link para criar uma nova senha.'); }
      catch (e) { erro(f, msgErro(e)); }
    };
  }

  /* ----- passo 2: código do Google Authenticator ----- */
  function telaCodigo(resolver) {
    const hint = resolver.hints.find(h => h.factorId === fb.TotpMultiFactorGenerator.FACTOR_ID) || resolver.hints[0];
    const f = mostrar(`<h1>Verificação em 2 etapas</h1><p>Abra o <b>Google Authenticator</b> no celular e digite o código de 6 dígitos da LURAG.</p>
      <input class="input lg-code" id="lg-cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" aria-label="Código de 6 dígitos">
      <button class="btn primary" type="submit">Confirmar</button>
      <button class="lg-link" type="button" id="lg-volta">Voltar</button>`);
    const inp = f.querySelector('#lg-cod'); inp.focus();
    inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 6); if (inp.value.length === 6) f.requestSubmit(); };
    f.onsubmit = async ev => {
      ev.preventDefault();
      if (inp.value.length !== 6) return erro(f, 'Digite os 6 dígitos.');
      const b = f.querySelector('[type=submit]'); b.disabled = true; erro(f, '');
      try { await resolver.resolveSignIn(fb.TotpMultiFactorGenerator.assertionForSignIn(hint.uid, inp.value)); }
      catch (e) { erro(f, msgErro(e)); b.disabled = false; inp.value = ''; inp.focus(); }
    };
    f.querySelector('#lg-volta').onclick = () => telaEntrar();
  }

  /* ----- primeiro acesso: confirmar e-mail ----- */
  let verificacaoEnviada = false;
  async function telaVerificarEmail(user) {
    if (!verificacaoEnviada) { verificacaoEnviada = true; try { await fb.sendEmailVerification(user); } catch (e) { console.warn(e); } }
    const f = mostrar(`<h1>Confirme o seu e-mail</h1><p>Enviamos um link de confirmação para:<br><b>${esc(user.email)}</b></p><p>Abra o e-mail (veja também o spam), toque no link e volte aqui.</p>
      <button class="btn primary" type="submit">Já confirmei</button>
      <button class="lg-link" type="button" id="lg-reenv">Reenviar o e-mail</button>
      <button class="lg-link" type="button" id="lg-sair">Sair</button>`);
    f.onsubmit = async ev => { ev.preventDefault(); await user.reload(); if (auth.currentUser && auth.currentUser.emailVerified) avaliar(auth.currentUser); else erro(f, 'Ainda não aparece como confirmado. Toque no link do e-mail e tente de novo.'); };
    f.querySelector('#lg-reenv').onclick = async () => { try { await fb.sendEmailVerification(user); erro(f, 'E-mail reenviado.'); } catch (e) { erro(f, msgErro(e)); } };
    f.querySelector('#lg-sair').onclick = () => fb.signOut(auth);
  }

  /* ----- primeiro acesso: ativar o Google Authenticator ----- */
  async function telaAtivar2fa(user) {
    const f0 = mostrar(`<h1>Ative a verificação em 2 etapas</h1><p>Preparando…</p>`);
    let secret;
    try { secret = await fb.TotpMultiFactorGenerator.generateSecret(await fb.multiFactor(user).getSession()); }
    catch (e) {
      console.error(e);
      if (e && e.code === 'auth/requires-recent-login') { await fb.signOut(auth); return telaEntrar('Entre de novo para ativar a verificação em 2 etapas.'); }
      erro(f0, msgErro(e));
      f0.insertAdjacentHTML('beforeend', '<button class="lg-link" type="button" id="lg-sair">Sair</button>');
      f0.querySelector('#lg-sair').onclick = () => fb.signOut(auth);
      return;
    }
    const url = secret.generateQrCodeUrl(user.email, APP_NOME);
    const celular = matchMedia('(pointer: coarse)').matches;
    const f = mostrar(`<h1>Ative a verificação em 2 etapas</h1>
      <ol><li>Instale o <b>Google Authenticator</b> no celular (Play Store ou App Store).</li>
      <li>${celular ? 'Toque em <b>Adicionar ao Authenticator</b> abaixo. Se não abrir, no app toque em <b>+</b> e <b>Inserir chave</b>, e cole a chave.' : 'No app, toque em <b>+</b> e <b>Ler QR code</b>, e aponte para o código abaixo.'}</li>
      <li>Digite aqui o código de 6 dígitos que aparecer.</li></ol>
      ${celular ? `<a class="btn" href="${esc(url)}">Adicionar ao Authenticator</a>` : '<div class="lg-qr" id="lg-qr"></div>'}
      <div class="lg-key" title="Chave para digitar no app">${esc(secret.secretKey)}</div>
      <input class="input lg-code" id="lg-cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" aria-label="Código de 6 dígitos">
      <button class="btn primary" type="submit">Ativar</button>
      <button class="lg-link" type="button" id="lg-sair">Sair</button>`);
    const qr = f.querySelector('#lg-qr');
    // QR com texto só ASCII e curto (a biblioteca de QR falha com acentos, ex.: "Gestão")
    const urlQr = 'otpauth://totp/LURAG:' + encodeURIComponent(user.email) + '?secret=' + secret.secretKey + '&issuer=LURAG&algorithm=SHA1&digits=6&period=30';
    let qrOk = false;
    if (qr && window.QRCode) {
      for (const nivel of ['M', 'L']) {
        try { qr.innerHTML = ''; new window.QRCode(qr, { text: urlQr, width: 190, height: 190, correctLevel: window.QRCode.CorrectLevel[nivel] }); qrOk = true; break; }
        catch (e) { console.warn('QR', nivel, e); }
      }
    }
    if (qr && !qrOk) qr.outerHTML = '<p>Digite a chave abaixo no app (toque em + e Inserir chave).</p>';
    const inp = f.querySelector('#lg-cod');
    inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 6); };
    f.onsubmit = async ev => {
      ev.preventDefault();
      if (inp.value.length !== 6) return erro(f, 'Digite os 6 dígitos do app.');
      const b = f.querySelector('[type=submit]'); b.disabled = true; erro(f, '');
      try {
        await fb.multiFactor(user).enroll(fb.TotpMultiFactorGenerator.assertionForEnrollment(secret, inp.value), 'Google Authenticator');
        await fb.signOut(auth);
        telaEntrar('Pronto, a verificação em 2 etapas está ativa. Entre de novo: depois da senha, o app vai pedir o código do Authenticator.');
      } catch (e) { erro(f, msgErro(e)); b.disabled = false; }
    };
    f.querySelector('#lg-sair').onclick = () => fb.signOut(auth);
  }

  /* ----- decide o que mostrar para quem está logado ----- */
  async function avaliar(user) {
    if (!user) { if (liberado) location.reload(); else telaEntrar(); return; }
    const fatores = fb.multiFactor(user).enrolledFactors || [];
    if (!fatores.length) return user.emailVerified ? telaAtivar2fa(user) : telaVerificarEmail(user);
    const tok = await user.getIdTokenResult();
    if (!tok.signInSecondFactor) { await fb.signOut(auth); return; }   // sessão antiga, sem o código: entra de novo
    if (liberado) return;
    liberado = true;
    tela.hidden = true; tela.innerHTML = '';
    window.__ponteOk(criarPonte(fb, app, auth, db, user));
  }
  fb.onAuthStateChanged(auth, u => { avaliar(u).catch(e => { console.error(e); telaEntrar(msgErro(e)); }); });
})();

/* ---------- o que o app recebe depois do login ---------- */
function criarPonte(fb, app, auth, db, user) {
  const fotos = new Map();
  const colecao = nome => {
    const mk = cs => ({
      orderBy: (campo, dir) => mk([...cs, fb.orderBy(campo, dir)]),
      limit: n => mk([...cs, fb.limit(n)]),
      onSnapshot: (cb, err) => fb.onSnapshot(fb.query(fb.collection(db, nome), ...cs),
        s => cb({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })) }),
        e => { console.warn(nome, e); if (err) err({ code: e.code === 'permission-denied' ? 'revoked' : e.code, message: e.message }); }),
      doc: id => {
        const r = fb.doc(db, nome, id);
        return {
          set: b => fb.setDoc(r, b).catch(e => { throw { code: e.code === 'permission-denied' ? 'invalid_argument' : e.code === 'resource-exhausted' ? 'resource_exhausted' : e.code, message: e.message }; }),
          get: async () => { const s = await fb.getDoc(r); return { exists: s.exists(), data: () => s.data() }; },
          delete: () => fb.deleteDoc(r),
        };
      },
    });
    return mk([]);
  };
  const dbApi = { collection: colecao };

  // dono: só a conta cujo e-mail está nas regras do Firestore consegue se registrar como dono
  let donoP = null;
  const ehDono = () => donoP || (donoP = (async () => {
    const r = fb.doc(db, 'acesso', user.uid);
    try { const s = await fb.getDoc(r); if (s.exists()) return !!s.data().dono; } catch (e) { console.warn(e); }
    try {
      const t = new Date().toISOString();
      await fb.setDoc(r, { papel: 'admin', dono: true, ativo: true, nome: user.displayName || '', email: user.email || '', criadoEm: t, atualizadoEm: t });
      return true;
    } catch { return false; }
  })());

  const perfilDe = async id => {
    try { const s = await fb.getDoc(fb.doc(db, 'acesso', id)); const d = s.exists() ? s.data() : {}; return { id, name: d.nome || '', email: d.email || null, avatarUrl: '', color: '#F39200', isMe: id === user.uid, guest: false }; }
    catch { return { id, name: '', email: null, avatarUrl: '', color: '#F39200', isMe: id === user.uid, guest: false }; }
  };
  const userApi = {
    me: async () => ({ id: user.uid, name: user.displayName || '', email: user.email || null, avatarUrl: '', color: '#F39200', isOwner: await ehDono(), canEdit: true }),
    id: async () => user.uid, isOwner: () => ehDono(), canEdit: async () => true, can: async () => true,
    profiles: async ids => Object.fromEntries(await Promise.all([...new Set([].concat(ids))].map(async id => [id, await perfilDe(id)]))),
    search: async () => [],
  };

  const lerDataUrl = blob => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(blob); });
  const novoId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const assetsApi = {
    upload: async blob => {
      const data = await lerDataUrl(blob);
      if (data.length > 1000000) throw { code: 'too_large' };          // limite de 1 MB por documento
      const id = novoId();
      await fb.setDoc(fb.doc(db, 'fotos', id), { data, criadoEm: new Date().toISOString() });
      fotos.set(id, Promise.resolve(data));
      return { id, url: data };
    },
  };
  const foto = id => {
    if (!fotos.has(id)) fotos.set(id, fb.getDoc(fb.doc(db, 'fotos', id)).then(s => (s.exists() ? s.data().data : '')).catch(() => ''));
    return fotos.get(id);
  };

  // fotos salvas aparecem como /_blob/<id>: troca pelo conteúdo guardado no banco
  const trocar = img => { const s = img.getAttribute('src') || ''; if (!s.startsWith('/_blob/')) return; const id = s.slice(7); foto(id).then(d => { if (d && img.getAttribute('src') === s) img.src = d; }); };
  const varrer = raiz => { if (raiz.tagName === 'IMG') trocar(raiz); if (raiz.querySelectorAll) raiz.querySelectorAll('img[src^="/_blob/"]').forEach(trocar); };
  new MutationObserver(ms => ms.forEach(m => { if (m.type === 'attributes') trocar(m.target); else m.addedNodes.forEach(n => n.nodeType === 1 && varrer(n)); }))
    .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  varrer(document.body);

  async function criarUsuario({ nome, email, senha }) {
    const app2 = fb.getApps().find(a => a.name === 'criador') || fb.initializeApp(CFG, 'criador');
    const a2 = fb.initializeAuth ? (app2.__auth || (app2.__auth = fb.initializeAuth(app2, { persistence: fb.inMemoryPersistence }))) : fb.getAuth(app2);
    const c = await fb.createUserWithEmailAndPassword(a2, email, senha);
    try { await fb.updateProfile(c.user, { displayName: nome }); } catch (e) { console.warn(e); }
    try { await fb.sendEmailVerification(c.user); } catch (e) { console.warn(e); }
    await fb.signOut(a2);
    return c.user.uid;
  }

  return {
    use: async n => (n === 'db' ? dbApi : n === 'user' ? userApi : n === 'assets' ? assetsApi : null),
    foto, criarUsuario,
    sair: async () => { await fb.signOut(auth); location.reload(); },
    trocarSenha: () => fb.sendPasswordResetEmail(auth, user.email),
  };
}
