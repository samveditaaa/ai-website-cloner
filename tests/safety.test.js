import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicIP, validatePublicUrl } from '../server/security.js';
import { extractJson, validateGenerated } from '../server/ai.js';

test('rejects local and private IP addresses', () => {
  for (const ip of ['127.0.0.1','10.0.0.1','192.168.1.2','169.254.169.254','0.0.0.0','100.64.1.1','::1','fc00::1','::ffff:127.0.0.1']) {
    assert.equal(isPublicIP(ip), false, ip);
  }
  assert.equal(isPublicIP('8.8.8.8'), true);
  assert.equal(isPublicIP('2606:4700:4700::1111'), true);
});

test('rejects unsafe URLs before navigation', async () => {
  for (const url of ['file:///etc/passwd','http://localhost','http://127.0.0.1','http://192.168.0.9','http://[::1]','http://example.com:8080','https://user:pass@example.com','not a URL']) {
    await assert.rejects(validatePublicUrl(url), undefined, url);
  }
});

test('parses plain and fenced JSON', () => {
  const generated = {jsx:'function App(){ return <h1>Hello</h1> }',css:'h1{color:blue}',summary:'Demo'};
  assert.deepEqual(extractJson(JSON.stringify(generated)), generated);
  assert.deepEqual(extractJson('' + '```json\n' + JSON.stringify(generated) + '\n```'), generated);
});

test('rejects missing, unsafe and invalid React code', () => {
  assert.ok(validateGenerated(null).length);
  assert.ok(validateGenerated({jsx:'function App(){ return <div>',css:''}).length);
  assert.ok(validateGenerated({jsx:'function App(){return <iframe src="https://example.com"/>}',css:''}).length);
  assert.ok(validateGenerated({jsx:'function App(){ return <div dangerouslySetInnerHTML={{__html: "x"}}/> }',css:''}).length);
  assert.deepEqual(validateGenerated({jsx:'function App(){return <main>Hello</main>}',css:'main {color: blue;}'}), []);
});
