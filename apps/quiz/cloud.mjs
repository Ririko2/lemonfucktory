import {emptyProgress, mergeProgress} from './core.mjs';
import {projectUrl, publishableKey, ownerId, ownerEmail} from './cloud-config.mjs';

const pageSize = 200;
const table = 'quiz_progress_events';

function isVerified(session) {
  const claims = session?.access_token.split('.')[1];
  if (!claims) return false;
  try {
    const payload = JSON.parse(atob(claims.replaceAll('-', '+').replaceAll('_', '/')));
    return payload.aal === 'aal2';
  } catch {
    return false;
  }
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
  let session;
  client.auth.onAuthStateChange((_event, next) => {
    session = next?.user.id === ownerId ? next : null;
    onState(session ? (isVerified(session) ? 'owner' : 'verify') : 'guest');
  });

  return {
    async signIn(username, password) {
      if (username.toLowerCase() !== 'ririko') throw new Error('用户名或密码错误。');
      unwrap(await client.auth.signInWithPassword({email: ownerEmail, password}));
    },
    async verify(code) {
      const factors = unwrap(await client.auth.mfa.listFactors());
      const factor = factors.totp.find(item => item.status === 'verified');
      if (!factor) throw new Error('管理员尚未绑定动态验证码。');
      unwrap(await client.auth.mfa.challengeAndVerify({factorId: factor.id, code}));
    },
    async changePassword(password) {
      unwrap(await client.auth.updateUser({password}));
    },
    async signOut() {
      unwrap(await client.auth.signOut({scope: 'local'}));
    },
    async sync(local, signal) {
      if (!isVerified(session)) throw new Error('请重新登录。');
      const events = [];
      let cursor;
      while (true) {
        signal.throwIfAborted();
        let query = client.from(table).select('event_id,event').order('event_id').limit(pageSize);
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
        const rows = pending.slice(start, start + pageSize).map(event => ({event_id: event[0], event}));
        unwrap(await client.from(table).upsert(rows, {onConflict: 'event_id', ignoreDuplicates: true}).abortSignal(signal));
      }
      return combined;
    }
  };
}
