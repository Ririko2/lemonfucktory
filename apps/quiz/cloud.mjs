import {emptyProgress, mergeProgress, validateBank} from './core.mjs?v=4';
import {projectUrl, publishableKey, ownerId, ownerEmail} from './cloud-config.mjs';

const pageSize = 200;
const table = 'quiz_progress_events';
const accountDomain = '@quiz.example.com';
const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,23}$/;

function accountFor(user) {
  if (!user) return null;
  if (user.id === ownerId) return {id: user.id, username: 'ririko', role: 'owner'};
  if (!user.email?.endsWith(accountDomain)) return null;
  const username = user.email.slice(0, -accountDomain.length);
  return usernamePattern.test(username) ? {id: user.id, username, role: 'member'} : null;
}

function usernameFor(input) {
  return input.trim().toLowerCase();
}

function unwrap({data, error}) {
  if (error) throw error;
  return data;
}

export function connectCloud(onState) {
  // Use a separate Supabase broadcast channel for each tab and keep it on reload.
  const tabKey = 'lemon-quiz-tab-v1';
  let tab = sessionStorage.getItem(tabKey);
  if (!tab) {
    tab = crypto.randomUUID();
    sessionStorage.setItem(tabKey, tab);
  }
  const client = globalThis.supabase.createClient(projectUrl, publishableKey, {
    auth: {
      storage: sessionStorage,
      storageKey: 'lemon-quiz-auth-v1-' + tab,
      detectSessionInUrl: false
    }
  });
  let userId;
  client.auth.onAuthStateChange((_event, next) => {
    const account = accountFor(next?.user);
    if (userId === account?.id) return;
    userId = account?.id;
    onState(account);
  });

  return {
    async signIn(input, password) {
      const username = usernameFor(input);
      if (!usernamePattern.test(username)) throw new Error('用户名或密码错误。');
      const email = username === 'ririko' ? ownerEmail : username + accountDomain;
      const {user} = unwrap(await client.auth.signInWithPassword({email, password}));
      if (accountFor(user)?.username !== username) throw new Error('此账号无法登录刷题站。');
    },
    async register(input, password) {
      const username = usernameFor(input);
      if (!usernamePattern.test(username) || ['ririko', 'tsukimi'].includes(username)) {
        throw new Error('请换一个用户名。');
      }
      const response = await client.auth.signUp({email: username + accountDomain, password});
      if (['user_already_exists', 'email_exists'].includes(response.error?.code)) {
        throw new Error('这个用户名已注册，请登录。');
      }
      if (response.error?.status === 429) throw new Error('申请过于频繁，请稍后再试。');
      if (response.error) throw new Error('提交失败，请稍后再试。');
      if (!response.data.session) throw new Error('申请未能登录，请尝试使用该用户名登录。');
    },
    async loadAccess(signal) {
      if (!userId) throw new Error('请重新登录。');
      const registration = unwrap(await client.from('quiz_registration_requests')
        .select('status').eq('user_id', userId).abortSignal(signal).maybeSingle());
      if (registration) return registration.status;
      const membership = unwrap(await client.from('quiz_members')
        .select('user_id').eq('user_id', userId).abortSignal(signal).maybeSingle());
      return membership ? 'approved' : 'unavailable';
    },
    async loadRegistrations(signal) {
      return unwrap(await client.from('quiz_registration_requests')
        .select('user_id,username,submitted_at').eq('status', 'pending')
        .order('submitted_at').order('user_id').limit(50).abortSignal(signal));
    },
    async reviewRegistration(id, approve) {
      const response = await client.rpc('review_quiz_registration', {p_user_id: id, p_approve: approve});
      if (response.error?.code === '22023') return false;
      unwrap(response);
      return true;
    },
    async changePassword(password) {
      unwrap(await client.auth.updateUser({password}));
    },
    async signOut() {
      unwrap(await client.auth.signOut({scope: 'local'}));
    },
    async loadBanks(signal) {
      if (!userId) throw new Error('请重新登录。');
      const rows = unwrap(await client.from('quiz_account_banks')
        .select('bank').order('id').abortSignal(signal));
      return rows.map(row => validateBank(row.bank));
    },
    async sync(local, signal) {
      const owner = userId;
      if (!owner) throw new Error('请重新登录。');
      const events = [];
      let cursor;
      while (true) {
        signal.throwIfAborted();
        let query = client.from(table).select('event_id,event').eq('owner_id', owner).order('event_id').limit(pageSize);
        if (cursor) query = query.gt('event_id', cursor);
        const page = unwrap(await query.abortSignal(signal));
        events.push(...page.map(row => row.event));
        if (page.length < pageSize) break;
        cursor = page.at(-1).event_id;
      }

      const combined = mergeProgress(local, {...emptyProgress(), events});
      const downloaded = new Set(events.map(event => event[0]));
      const pending = local.events.filter(event => !downloaded.has(event[0]));
      for (let start = 0; start < pending.length; start += pageSize) {
        signal.throwIfAborted();
        const rows = pending.slice(start, start + pageSize).map(event => ({event_id: event[0], owner_id: owner, event}));
        unwrap(await client.from(table).upsert(rows, {onConflict: 'event_id', ignoreDuplicates: true}).abortSignal(signal));
      }
      return combined;
    }
  };
}
