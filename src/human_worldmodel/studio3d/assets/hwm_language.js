/* Optional on-device language model. The studio works without this pack.
 * No dynamic input is used in a URL. Only a byte-identical, verified bundle
 * may start a worker. The stored blob contains no user prompts or outcomes.
 */
(function (root) {
  'use strict';
  const studio = (root.HWMStudio ||= {});
  const digest = '50c169988826e03c68c3310e4ea8bb5a4bef72803484926a80678393cef43029';
  const size = 147781038;
  const chunk = 32 * 1024 * 1024;
  const parts = [68628, 36601, 11905541, 17082730, 118346824];
  const DB = 'hwm-studio-language';
  const key = 'e5-small-v1';
  const notices = parts.reduce((a, b) => a + b, 0);

  // Stringified into an isolated module worker. All dynamic imports are
  // slices from the checked blob. No fetch, storage or view access required.
  function languageWorker() {
    let runtime, tokenizer, session;
    const reference = [];
    const examples = {
      walk: [
        '걷기 산책 도보로 이동하기',
        '동네를 걸어서 돌아다니다',
        '천천히 공원을 한 바퀴 돌기',
        'walking a short stroll on foot',
      ],
      run: [
        '달리기 조깅 뜀박질 러닝',
        '전속력으로 뛰어가다',
        '마라톤 전력질주를 했다',
        'running a race or jogging',
      ],
      cycle: ['자전거를 타고 페달 밟기', '라이딩 바이크 사이클', 'ride a bike cycling to work'],
      lift: [
        '헬스장에서 근력 운동 웨이트 트레이닝',
        '무거운 덤벨을 들다',
        'lifting weights in the gym',
        'I trained with weights',
      ],
      meal: [
        '아침 식사를 하다 저녁 먹기',
        '음식을 먹고 배를 채우다',
        '파스타 한 접시 먹기',
        '빵을 먹었어요',
        'eating food for lunch or dinner',
      ],
      coffee: ['커피 한 잔 카페인 섭취', '라떼 에스프레소를 마셨다', 'drinking a caffeinated coffee or espresso'],
      water: ['물 마시기 수분 섭취', '생수를 들이켜다', 'I drank a glass of water'],
      sleep: ['잠을 자다 수면', '지난 밤 잤다', '피곤해서 눈을 붙였어요', 'how many hours did I sleep last night'],
      stress: [
        '압박감 때문에 긴장하다 스트레스',
        '발표가 걱정되고 불안하다',
        'nervous and stressed before a meeting',
      ],
      heat: ['기온이 높아서 덥다', '더운 날씨 폭염 무더위', 'it is very hot outside today'],
      none: [
        '일상 대화',
        '아무것도 하지 않음',
        '오늘 날씨는 어떤가요',
        '영화나 게임을 즐겨요',
        '몸이 아파요',
        'other activity or question',
        'tell me about yourself',
        'coding and homework',
      ],
    };
    async function vector(text) {
      const { ids } = tokenizer.encode('query: ' + text);
      if (ids.length > 512) throw Error('length');
      const feeds = {};
      for (const name of session.inputNames) {
        const data = BigInt64Array.from(ids, (x) =>
          BigInt(name === 'input_ids' ? x : name === 'attention_mask' ? 1 : 0),
        );
        feeds[name] = new runtime.Tensor('int64', data, [1, ids.length]);
      }
      const out = await session.run(feeds);
      const tensor = out[session.outputNames[0]],
        values = tensor.data;
      const pooled = new Float32Array(values.length / ids.length);
      for (let i = 0; i < values.length; i++) pooled[i % pooled.length] += values[i];
      tensor.dispose();
      const norm = Math.hypot(...pooled);
      return pooled.map((value) => value / norm);
    }
    async function moduleFrom(blob) {
      const url = URL.createObjectURL(blob);
      try {
        return await import(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    async function load([engine, encoder, wasm, vocab, weights]) {
      runtime = await moduleFrom(engine);
      const { Tokenizer } = await moduleFrom(encoder);
      runtime.env.wasm.numThreads = 1;
      const localWasm = URL.createObjectURL(wasm);
      runtime.env.wasm.wasmPaths = { wasm: localWasm };
      runtime.env.logLevel = 'error';
      tokenizer = new Tokenizer(JSON.parse(await vocab.text()), {});
      session = await runtime.InferenceSession.create(new Uint8Array(await weights.arrayBuffer()), {
        executionProviders: ['wasm'],
      });
      URL.revokeObjectURL(localWasm);
      for (const [label, lines] of Object.entries(examples)) {
        const vectors = [];
        for (const line of lines) vectors.push(await vector(line));
        reference.push([label, vectors]);
      }
    }
    async function classify(text) {
      const a = await vector(text);
      const candidates = reference
        .map(([label, examples]) => {
          const similarity = Math.max(...examples.map((b) => b.reduce((sum, x, i) => sum + x * a[i], 0)));
          return { label, similarity };
        })
        .sort((a, b) => b.similarity - a.similarity);
      const [best, next] = candidates;
      // The scores are cosine similarities, never medical confidence.
      if (best.similarity < 0.868 || best.similarity - next.similarity < 0.016 || best.label === 'none')
        return null;
      return best.label;
    }
    self.onmessage = async ({ data }) => {
      try {
        if (data.load) {
          await load(data.load);
          self.postMessage({ id: data.id, ready: true });
        } else {
          self.postMessage({ id: data.id, label: await classify(data.text) });
        }
      } catch {
        self.postMessage({ id: data.id, failed: true });
      }
    };
  }

  async function verified(blob) {
    if (!(blob instanceof Blob) || blob.size !== size) throw Error('integrity');
    if (!root.crypto?.subtle) throw Error('unavailable');
    const bytes = new Uint8Array(await root.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    if (Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('') !== digest) throw Error('integrity');
    return blob;
  }

  // A single binary value. Requests are considered complete only after the
  // transaction commits, since storage quotas can fail at commit time.
  function stored(op, value) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DB, 1);
      const fail = () => reject(Error('storage'));
      open.onupgradeneeded = () => open.result.createObjectStore('packs');
      open.onerror = fail;
      open.onblocked = fail;
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('packs', op === 'put' || op === 'delete' ? 'readwrite' : 'readonly');
        const table = tx.objectStore('packs');
        const request = op === 'put' ? table.put(value, key) : table[op](key);
        tx.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        tx.onabort = () => {
          db.close();
          fail();
        };
      };
    });
  }

  async function download(progress, signal) {
    const buffers = [];
    let loaded = 0;
    for (let offset = 0; offset < size; offset += chunk) {
      const path = 'assets/e5-' + digest.slice(0, 16) + '/' + offset / chunk + '.bin';
      const response = await fetch(path, {
        cache: 'no-store',
        credentials: 'omit',
        mode: 'same-origin',
        redirect: 'error',
        signal,
      });
      if (!response.ok || !response.body) throw Error('network');
      const reader = response.body.getReader(),
        end = Math.min(size, offset + chunk);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        if (loaded > end) {
          await reader.cancel();
          throw Error('integrity');
        }
        buffers.push(value);
        progress(loaded / size);
      }
      if (loaded !== end) throw Error('network');
    }
    return new Blob(buffers);
  }

  // Keep amounts, units and timing in the deterministic parser. Semantic
  // matching may only insert one missing activity per clause. The result
  // is a draft and needs explicit review in the UI before simulation.
  async function suggest(input, options, classify) {
    const parse = studio.ScenarioPrompt.parse;
    const direct = parse(input, options);
    if (direct.keep) return direct;
    const eligible = ['unknown', 'quantity', 'movement'];
    if (!direct.ok && (!eligible.includes(direct.error) || /[<>]/.test(input))) return direct;
    const clauses = input.split(
      /(\n|,+(?!\d)|;|\+|그리고|(?:마시|먹|하|히|치|받|달리|쉬|타|돌|들|밟|자|내리|잡|가|먹었|마셨)고\s+|\band(?:\s+then)?\b|\bthen\b)/iu,
    );
    if (clauses.length > 31) return direct;
    let count = 0;
    for (let i = 0; i < clauses.length; i += 2) {
      const phrase = clauses[i].trim();
      if (!phrase) continue;
      const parsed = parse(phrase, options);
      if (parsed.ok || !eligible.includes(parsed.error)) continue;
      const label = await classify(phrase);
      if (!Object.hasOwn(studio.Dynamics.events, label)) continue;
      const proposal = phrase + ' ' + label + ' ';
      const inferred = parse(proposal, options);
      if (inferred.ok && inferred.events.length === 1 && inferred.events[0].kind === label) {
        clauses[i] = proposal;
        count++;
      }
    }
    if (count === 0) return direct;
    const result = parse(clauses.join(''), options);
    return result.ok ? { ...result, suggested: count } : direct;
  }

  function create({ hosted = false, change = () => {} } = {}) {
    let state = 'idle',
      saved = false,
      worker = null,
      pack = null,
      controller = null,
      progress = 0,
      serial = 0,
      enabled = false;
    const pending = new Map();
    function info() {
      return { state, saved, progress, enabled, hosted, size };
    }
    function notify(next) {
      state = next;
      change(info());
    }
    function request(input, timeout) {
      if (!worker) throw Error('unavailable');
      return new Promise((resolve, reject) => {
        const id = ++serial;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(Error('timeout'));
        }, timeout);
        pending.set(id, { resolve, reject, timer });
        worker.postMessage({ ...input, id });
      });
    }
    function stop() {
      worker?.terminate();
      worker = null;
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error('abort'));
      }
      pending.clear();
      enabled = false;
      pack = null;
    }
    async function launch(blob) {
      let offset = 0;
      const load = parts.map((length, i) => {
        const piece = blob.slice(
          offset,
          offset + length,
          i < 2 ? 'text/javascript' : i === 2 ? 'application/wasm' : 'application/octet-stream',
        );
        offset += length;
        return piece;
      });
      const url = URL.createObjectURL(
        new Blob(['(' + languageWorker.toString() + ')()'], { type: 'text/javascript' }),
      );
      try {
        worker = new Worker(url, { type: 'module' });
      } finally {
        URL.revokeObjectURL(url);
      }
      worker.onmessage = ({ data }) => {
        const p = pending.get(data.id);
        if (!p) return;
        clearTimeout(p.timer);
        pending.delete(data.id);
        if (data.failed) p.reject(Error('runtime'));
        else p.resolve(data);
      };
      worker.onerror = () => {
        for (const p of pending.values()) {
          clearTimeout(p.timer);
          p.reject(Error('runtime'));
        }
        pending.clear();
      };
      await request({ load }, 120000);
    }
    async function inspect() {
      if (state !== 'idle') return info();
      try {
        const exists = await stored('count');
        if (state === 'idle' && exists) {
          saved = true;
          notify('stored');
        }
      } catch {
        /* private browsing or disabled IndexedDB */
      }
      return info();
    }
    async function install(source) {
      if (controller || state === 'ready') throw Error('busy');
      const task = new AbortController();
      controller = task;
      const guard = () => {
        if (task.signal.aborted) throw Error('abort');
      };
      try {
        if (!root.Worker || !root.WebAssembly || !root.crypto?.subtle) throw Error('unavailable');
        let blob;
        if (source === 'download') {
          if (!hosted) throw Error('unavailable');
          progress = 0;
          notify('download');
          blob = await download((done) => {
            if (Math.floor(progress * 100) !== Math.floor(done * 100)) {
              progress = done;
              notify('download');
            }
          }, task.signal);
        } else if (source === 'cached') {
          notify('read');
          blob = await stored('get');
          if (!blob) {
            saved = false;
            throw Error('storage');
          }
        } else blob = source;
        guard();
        notify('verify');
        await verified(blob);
        guard();
        notify('load');
        await launch(blob);
        guard();
        if (source !== 'cached') {
          notify('save');
          try {
            await stored('put', blob);
            saved = true;
          } catch {
            saved = false;
          }
        } else saved = true;
        guard();
        pack = blob;
        enabled = true;
        notify('ready');
      } catch (error) {
        stop();
        if (source === 'cached' && error.message === 'integrity') {
          await stored('delete').catch(() => {});
          saved = false;
        }
        notify(saved ? 'stored' : 'idle');
        if (task.signal.aborted) throw Error('abort');
        if (error instanceof TypeError) throw Error('network');
        throw error;
      } finally {
        controller = null;
      }
      return info();
    }
    function release() {
      if (controller) {
        controller.abort();
        stop();
        return;
      }
      stop();
      notify(saved ? 'stored' : 'idle');
    }
    async function remove() {
      if (controller) throw Error('busy');
      stop();
      if (saved) await stored('delete');
      saved = false;
      notify('idle');
    }
    async function analyze(text, options) {
      if (!enabled || state !== 'ready') return studio.ScenarioPrompt.parse(text, options);
      return suggest(text, options, async (phrase) => (await request({ text: phrase }, 15000)).label);
    }
    return {
      info,
      inspect,
      install,
      release,
      remove,
      analyze,
      enable(value) {
        enabled = !!value && state === 'ready';
        notify(state);
      },
      file() {
        return pack;
      },
      licenses() {
        return pack?.slice(notices).text();
      },
    };
  }
  studio.LanguagePack = Object.freeze({ create, suggest, digest, size, verified });
})(globalThis);
