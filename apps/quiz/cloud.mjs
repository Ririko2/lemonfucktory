import {emptyProgress, mergeProgress, validateBank} from './core.mjs?v=4';
import {projectUrl, publishableKey, ownerId, ownerEmail} from './cloud-config.mjs';

const pageSize = 200;
const table = 'quiz_progress_events';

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
    onState(session ? 'owner' : 'guest');
  });

  return {
    async signIn(username, password) {
      if (username.toLowerCase() !== 'ririko') throw new Error('用户名或密码错误。');
      unwrap(await client.auth.signInWithPassword({email: ownerEmail, password}));
    },
    async changePassword(password) {
      unwrap(await client.auth.updateUser({password}));
    },
    async signOut() {
      unwrap(await client.auth.signOut({scope: 'local'}));
    },
    async loadBanks(signal) {
      if (!session) throw new Error('请重新登录。');
      const rows = unwrap(await client.from('quiz_account_banks')
        .select('bank').order('id').abortSignal(signal));
      return rows.map(row => validateBank(row.bank));
    },
    async sync(local, signal) {
      if (!session) throw new Error('请重新登录。');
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
