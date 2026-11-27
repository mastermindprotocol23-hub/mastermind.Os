/**
 * Maison POS + Kitchen Display (KDS)
 * Unified Database Manager: Local Storage + Turso Edge Database
 * 
 * - Zero Setup Required: Works instantly out-of-the-box just like before.
 * - Turso Lifetime Free Cloud Database: When configured, automatically syncs
 *   across all devices (phones, tablets, PCs) in real time.
 * - Offline-First: Always preserves data locally so business never stops.
 */

(function (window) {
  'use strict';

  const STORAGE_CFG_KEY = 'maison_turso_cfg';
  const STATE_KEY = 'maison_pos_v2';
  const OLD_KEY = 'maison_pos_v1';
  const CHANNEL_NAME = 'maison_broadcast_channel';

  class TursoDB {
    constructor() {
      this.url = '';
      this.authToken = '';
      this.lastUpdatedAt = 0;
      this.isConnected = false;
      this.lastError = null;
      this.listeners = new Set();
      this.pollTimer = null;
      this.isPolling = false;
      this.isSyncing = false;
      this.channel = null;

      try {
        if ('BroadcastChannel' in window) {
          this.channel = new BroadcastChannel(CHANNEL_NAME);
          this.channel.onmessage = (e) => {
            if (e.data && e.data.type === 'sync' && e.data.payload) {
              this.notifyListeners(e.data.payload, e.data.updatedAt || Date.now());
            }
          };
        }
      } catch (_) {}

      this.initCredentials();
    }

    normalizeUrl(raw) {
      if (!raw) return '';
      let u = String(raw).trim();
      if (u.startsWith('libsql://')) {
        u = 'https://' + u.slice('libsql://'.length);
      } else if (!u.startsWith('http://') && !u.startsWith('https://')) {
        u = 'https://' + u;
      }
      return u.replace(/\/+$/, '');
    }

    initCredentials() {
      // 1. Check window.TURSO_CONFIG (from config.js)
      if (window.TURSO_CONFIG && window.TURSO_CONFIG.url && window.TURSO_CONFIG.authToken) {
        this.url = this.normalizeUrl(window.TURSO_CONFIG.url);
        this.authToken = String(window.TURSO_CONFIG.authToken).trim();
        return;
      }

      // 2. Check URL search params or hash params (e.g. for one-click setup on tablets)
      try {
        const params = new URLSearchParams(window.location.search || window.location.hash.replace(/^#/, '?'));
        const u = params.get('turso_url') || params.get('db_url');
        const t = params.get('turso_token') || params.get('db_token');
        if (u && t) {
          this.setCredentials(u, t, true);
          return;
        }
      } catch (_) {}

      // 3. Check cached connection settings
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_CFG_KEY) || '{}');
        if (saved && saved.url && saved.authToken) {
          this.url = this.normalizeUrl(saved.url);
          this.authToken = String(saved.authToken).trim();
        }
      } catch (_) {}
    }

    isConfigured() {
      return Boolean(this.url && this.authToken);
    }

    setCredentials(url, authToken, persist = true) {
      this.url = this.normalizeUrl(url);
      this.authToken = String(authToken || '').trim();
      this.isConnected = false;
      this.lastError = null;

      if (persist) {
        try {
          localStorage.setItem(STORAGE_CFG_KEY, JSON.stringify({ url: this.url, authToken: this.authToken }));
        } catch (_) {}
      }
    }

    clearCredentials() {
      this.url = '';
      this.authToken = '';
      this.isConnected = false;
      this.lastError = null;
      try {
        localStorage.removeItem(STORAGE_CFG_KEY);
      } catch (_) {}
    }

    encodeValue(val) {
      if (val === null || val === undefined) return { type: 'null' };
      if (typeof val === 'number') {
        if (Number.isInteger(val)) return { type: 'integer', value: String(val) };
        return { type: 'float', value: val };
      }
      if (typeof val === 'boolean') {
        return { type: 'integer', value: val ? '1' : '0' };
      }
      return { type: 'text', value: String(val) };
    }

    decodeValue(valObj) {
      if (!valObj || valObj.type === 'null') return null;
      if (valObj.type === 'integer') return Number(valObj.value);
      if (valObj.type === 'float') return Number(valObj.value);
      if (valObj.type === 'text') return valObj.value;
      if (valObj.type === 'blob') return valObj.base64;
      return valObj.value;
    }

    async batch(statements) {
      if (!this.isConfigured()) {
        throw new Error('Turso credentials are not configured.');
      }

      const requests = statements.map(st => {
        const sql = typeof st === 'string' ? st : st.sql;
        const args = (typeof st === 'object' && st.args ? st.args : []).map(a => this.encodeValue(a));
        return {
          type: 'execute',
          stmt: { sql, args }
        };
      });

      requests.push({ type: 'close' });

      const pipelineUrl = `${this.url}/v2/pipeline`;
      const response = await fetch(pipelineUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.authToken}`
        },
        body: JSON.stringify({ requests })
      });

      if (!response.ok) {
        let errMsg = `HTTP ${response.status} (${response.statusText})`;
        try {
          const errData = await response.json();
          if (errData.message || errData.error) {
            errMsg += `: ${errData.message || errData.error}`;
          }
        } catch (_) {}
        this.isConnected = false;
        this.lastError = errMsg;
        throw new Error(errMsg);
      }

      const data = await response.json();
      const results = [];

      for (let i = 0; i < statements.length; i++) {
        const r = data.results[i];
        if (!r) break;
        if (r.type === 'error') {
          const msg = r.error?.message || 'Turso query execution error';
          this.lastError = msg;
          throw new Error(msg);
        }
        if (r.type === 'ok' && r.response?.type === 'execute') {
          const res = r.response.result;
          const cols = (res.cols || []).map(c => c.name);
          const rows = (res.rows || []).map(row => {
            const rowObj = {};
            row.forEach((colVal, idx) => {
              rowObj[cols[idx]] = this.decodeValue(colVal);
            });
            return rowObj;
          });
          results.push({ cols, rows, affectedRows: res.affected_row_count || 0 });
        } else {
          results.push({ cols: [], rows: [], affectedRows: 0 });
        }
      }

      this.isConnected = true;
      this.lastError = null;
      return results;
    }

    async execute(sql, args = []) {
      const res = await this.batch([{ sql, args }]);
      return res[0];
    }

    async testConnection() {
      const start = performance.now();
      await this.execute('SELECT 1 as ok;');
      const latency = Math.round(performance.now() - start);
      this.isConnected = true;
      return latency;
    }

    async initTables() {
      const stmts = [
        `CREATE TABLE IF NOT EXISTS maison_state (
          key TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS maison_orders (
          id TEXT PRIMARY KEY,
          order_no TEXT NOT NULL,
          status TEXT NOT NULL,
          payment_status TEXT NOT NULL,
          total_cents INTEGER NOT NULL,
          data TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );`,
        `CREATE TABLE IF NOT EXISTS maison_images (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );`
      ];

      return await this.batch(stmts);
    }

    // Always loads immediately from local cache, then checks Turso if configured
    async loadState() {
      let localData = null;
      try {
        const raw = localStorage.getItem(STATE_KEY) || localStorage.getItem(OLD_KEY);
        if (raw) localData = JSON.parse(raw);
      } catch (_) {}

      if (this.isConfigured()) {
        try {
          const res = await this.execute(
            'SELECT data, updated_at FROM maison_state WHERE key = ?;',
            [STATE_KEY]
          );
          if (res && res.rows && res.rows.length > 0) {
            const row = res.rows[0];
            const remoteTime = Number(row.updated_at) || 0;
            const remoteData = JSON.parse(row.data);
            this.lastUpdatedAt = remoteTime;
            this.isConnected = true;
            // Update local cache
            try { localStorage.setItem(STATE_KEY, row.data); } catch (_) {}
            return { data: remoteData, updatedAt: remoteTime, source: 'turso' };
          } else if (localData) {
            // Turso empty but local data exists -> upload to Turso
            await this.initTables();
            await this.saveState(localData);
            return { data: localData, updatedAt: Date.now(), source: 'migrated' };
          }
        } catch (err) {
          if (String(err.message).includes('no such table')) {
            try { await this.initTables(); } catch (_) {}
          }
          console.warn('Turso offline or error; using local storage:', err.message);
          this.lastError = err.message;
        }
      }

      // Return local cache if available
      if (localData) {
        return { data: localData, updatedAt: Date.now(), source: 'local' };
      }
      return null;
    }

    // Always saves to local storage & broadcast channel, and to Turso if configured
    async saveState(stateObj) {
      const now = Date.now();
      const jsonStr = JSON.stringify(stateObj);

      // 1. Instant local storage persistence (business never loses data)
      try {
        localStorage.setItem(STATE_KEY, jsonStr);
      } catch (_) {}

      // 2. Instant real-time broadcast to all open tabs/screens on this device
      try {
        if (this.channel) {
          this.channel.postMessage({ type: 'sync', payload: stateObj, updatedAt: now });
        }
      } catch (_) {}

      // 3. Cloud persistence if Turso is configured
      if (this.isConfigured()) {
        try {
          const stmts = [
            {
              sql: `INSERT INTO maison_state (key, data, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at;`,
              args: [STATE_KEY, jsonStr, now]
            }
          ];

          if (Array.isArray(stateObj.orders)) {
            const recentOrders = stateObj.orders.slice(-50);
            for (const o of recentOrders) {
              stmts.push({
                sql: `INSERT INTO maison_orders (id, order_no, status, payment_status, total_cents, data, created_at, updated_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                      ON CONFLICT(id) DO UPDATE SET
                        status = excluded.status,
                        payment_status = excluded.payment_status,
                        total_cents = excluded.total_cents,
                        data = excluded.data,
                        updated_at = excluded.updated_at;`,
                args: [
                  o.id || '',
                  o.no || '',
                  o.st || 'preparing',
                  o.pay || 'unpaid',
                  o.total || 0,
                  JSON.stringify(o),
                  o.at || now,
                  now
                ]
              });
            }
          }

          await this.batch(stmts);
          this.lastUpdatedAt = now;
          this.isConnected = true;
        } catch (err) {
          console.warn('Could not sync to Turso cloud:', err.message);
          this.lastError = err.message;
          throw err;
        }
      }

      this.lastUpdatedAt = now;
      return now;
    }

    async checkForUpdates() {
      if (!this.isConfigured() || this.isSyncing) return null;
      try {
        const res = await this.execute(
          'SELECT updated_at FROM maison_state WHERE key = ?;',
          [STATE_KEY]
        );
        if (res && res.rows && res.rows.length > 0) {
          const remoteTime = Number(res.rows[0].updated_at) || 0;
          if (remoteTime > this.lastUpdatedAt) {
            return remoteTime;
          }
        }
        return null;
      } catch (err) {
        if (String(err.message).includes('no such table')) {
          await this.initTables();
        }
        return null;
      }
    }

    async saveImage(id, base64Data) {
      if (!this.isConfigured()) return;
      const now = Date.now();
      try {
        await this.execute(
          `INSERT INTO maison_images (id, data, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at;`,
          [id, base64Data, now]
        );
      } catch (_) {}
    }

    async deleteImage(id) {
      if (!this.isConfigured()) return;
      try {
        await this.execute('DELETE FROM maison_images WHERE id = ?;', [id]);
      } catch (_) {}
    }

    async loadAllImages() {
      if (!this.isConfigured()) return {};
      try {
        const res = await this.execute('SELECT id, data FROM maison_images;');
        const images = {};
        if (res && res.rows) {
          for (const row of res.rows) {
            images[row.id] = row.data;
          }
        }
        return images;
      } catch (_) {
        return {};
      }
    }

    notifyListeners(data, updatedAt) {
      for (const fn of this.listeners) {
        try { fn(data, updatedAt); } catch (_) {}
      }
    }

    onSync(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }

    startPolling(intervalMs = 2500) {
      if (this.isPolling) return;
      this.isPolling = true;

      const poll = async () => {
        if (!this.isPolling) return;
        if (this.isConfigured() && !this.isSyncing) {
          try {
            const hasNewer = await this.checkForUpdates();
            if (hasNewer) {
              this.isSyncing = true;
              const res = await this.loadState();
              if (res && res.data) {
                this.notifyListeners(res.data, res.updatedAt);
              }
            }
          } catch (_) {} finally {
            this.isSyncing = false;
          }
        }
        if (this.isPolling) {
          this.pollTimer = setTimeout(poll, intervalMs);
        }
      };

      this.pollTimer = setTimeout(poll, intervalMs);
    }

    stopPolling() {
      this.isPolling = false;
      if (this.pollTimer) {
        clearTimeout(this.pollTimer);
        this.pollTimer = null;
      }
    }
  }

  window.turso = new TursoDB();
})(window);
