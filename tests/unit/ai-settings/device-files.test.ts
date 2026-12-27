/** The model files of a device: what is offered, the download outside of the screens, and what a new or a removed file changes. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createElement } from 'react';

import { removeFile, takeInUse } from '#app/components/model/device-files';
import { createModelDownload, type Arriving } from '#app/components/model/model-download';
import { deviceRows, filesOnDisk, mustMakeRoom, type DeviceRowsInput } from '#app/components/settings/ai-device-model';
import { DeviceRowView } from '#app/components/settings/ai-device-rows';
import type { Capability } from '#app/lib/ai/contracts';
import { DEVICE_MODELS, offersFor, type DeviceModel } from '#app/lib/ai/lm/device-models';
import type { PackState } from '#app/lib/packs/manifest';
import { setErrorReporter } from '#app/lib/report-error';
import { createFakePacks, FAKE_DEVICES, fileModel } from '../../support/fake-ai-services';
import { createFakeConnections, fakeView } from '../../support/fake-connections';
import { buttonsOf, render, textOf } from './render';

const E4B = 'lm-gemma-4-e4b-gpu';
const OLD_E4B = 'lm-gemma-4-e4b-web';
const B12 = 'lm-gemma-4-12b-gpu';
const E2B = 'lm-gemma-4-e2b-gpu';
const READY: PackState = { state: 'ready', version: '1' };

function modelOf(packId: string): DeviceModel {
  const model = DEVICE_MODELS.find((one) => one.packId === packId);
  assert.ok(model !== undefined);
  return model;
}

const ALL_LISTED = new Set(DEVICE_MODELS.map(({ packId }) => packId));

function rowsOf(device: Capability, more: Partial<Omit<DeviceRowsInput, 'states'>> & { files?: readonly (readonly [string, PackState])[] } = {}) {
  const { files = [], ...others } = more;
  return deviceRows({ offers: offersFor(device), listed: ALL_LISTED, failed: [], arriving: null, ...others, states: new Map(files) });
}

const shortly = (rows: ReturnType<typeof rowsOf>): string[] => rows.map((row) => row.kind + ' ' + row.model.packId + (row.kind === 'offer' ? ' ' + row.offer : ''));

describe('the rows of the model files', () => {
  it('offer each kind of device what it can run', () => {
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.computer)), ['offer ' + E4B + ' first']);
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.phone)), ['offer ' + E2B + ' try-phone']);
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.oldPhone)), []);
  });

  it('offer the big file only after the small one is here, because the app goes back to that', () => {
    const files = [[E4B, READY]] as const;
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.computer, { files })), ['here ' + E4B, 'offer ' + B12 + ' try-memory']);
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.bigComputer, { files })), ['here ' + E4B, 'offer ' + B12 + ' bigger']);
  });

  it('offer nothing that the server does not have', () => {
    assert.deepEqual(rowsOf(FAKE_DEVICES.computer, { listed: new Set() }), []);
  });

  it('show a half file, a stopped one and one that another tab gets, and nothing after a cancel', () => {
    const half: PackState = { state: 'paused', received: 10, total: 100 };
    const [row] = rowsOf(FAKE_DEVICES.computer, { files: [[E4B, half]] });
    assert.ok(row?.kind === 'arriving');
    assert.deepEqual([row.doneBytes, row.totalBytes, row.isPaused, row.fault], [10, 100, true, null]);

    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.phone, { files: [[E4B, READY]], failed: [E4B] })), ['stopped ' + E4B, 'offer ' + E2B + ' try-phone']);
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.oldPhone, { files: [[E4B, { state: 'other-tab' }]] })), ['elsewhere ' + E4B]);
    const cancelled: PackState = { state: 'failed', failure: 'cancelled', received: 0 };
    assert.deepEqual(shortly(rowsOf(FAKE_DEVICES.oldPhone, { files: [[E4B, cancelled]] })), []);
  });

  it('ask which file goes before a third one comes, and count a half one too', () => {
    const half: PackState = { state: 'paused', received: 10, total: 100 };
    const rows = rowsOf(FAKE_DEVICES.phone, { files: [[E4B, READY], [B12, half]] });
    assert.deepEqual(filesOnDisk(rows).map(({ packId }) => packId), [E4B, B12]);
    assert.deepEqual(mustMakeRoom(rows, modelOf(E2B)).map(({ packId }) => packId), [E4B, B12]);
    assert.deepEqual(mustMakeRoom(rows, modelOf(B12)), []);
    assert.deepEqual(mustMakeRoom(rowsOf(FAKE_DEVICES.phone, { files: [[E4B, READY]] }), modelOf(E2B)), []);
  });
});

describe('a row of a model file on the screen', () => {
  const nothing = { onGet: () => {}, onRemove: () => {}, onPause: () => {}, onGoOn: () => {}, onStartAgain: () => {} };
  const drawn = (row: Parameters<typeof DeviceRowView>[0]['row']) => {
    const html = render(createElement(DeviceRowView, { row, ...nothing }));
    return { html, text: textOf(html), buttons: buttonsOf(html) };
  };
  const arriving = { kind: 'arriving', model: modelOf(B12), doneBytes: 1_900_000_000, totalBytes: 6_410_108_448, isPaused: false, fault: null } as const;

  it('names the file and its size', () => {
    const here = drawn({ kind: 'here', model: modelOf(E4B), newer: null });
    assert.match(here.text, /^This device Gemma 4 E4B, 3\.4 GB\./u);
    assert.deepEqual(here.buttons, ['Remove']);
  });

  it('says that a file for a phone is not tested there', () => {
    const offer = drawn({ kind: 'offer', model: modelOf(E2B), offer: 'try-phone' });
    assert.match(offer.text, /Not tested on phones\./u);
    assert.deepEqual(offer.buttons, ['Get it, 2.4 GB']);
  });

  it('can be paused while it comes, and removed only when it stands', () => {
    const running = drawn(arriving);
    assert.deepEqual(running.buttons, ['Pause']);
    assert.match(running.html, /<progress[^>]*value="1900000000"/u);
    const paused = drawn({ ...arriving, isPaused: true });
    assert.match(paused.text, /Paused at 1\.9 GB of 6\.4 GB/u);
    assert.deepEqual(paused.buttons, ['Go on', 'Remove']);
  });

  it('has a sentence for every reason to stand still', () => {
    const faults = ['network', 'hash', 'no-room', 'evicted', 'other-tab'] as const;
    const said = faults.map((fault) => drawn({ ...arriving, isPaused: true, fault }).text);
    assert.equal(new Set(said).size, faults.length);
    for (const text of said) assert.doesNotMatch(text, /settings[A-Z]|\{\{/u);
  });

  it('offers a stopped model one more start', () => {
    const stopped = drawn({ kind: 'stopped', model: modelOf(B12) });
    assert.match(stopped.text, /This model stopped twice/u);
    assert.deepEqual(stopped.buttons, ['Start it once more', 'Remove']);
  });

  it('offers the file that follows an old one', () => {
    const old = drawn({ kind: 'here', model: modelOf(OLD_E4B), newer: modelOf(E4B) });
    assert.match(old.text, /3\.4 GB/u);
    assert.equal(old.buttons.length, 2);
  });
});

function begin(packs = createFakePacks()) {
  const seen: (Arriving | null)[] = [];
  const arrived: { packId: string; wasShown: boolean }[] = [];
  const download = createModelDownload({
    getPacks: () => packs,
    onHere: async ({ packId }) => void arrived.push({ packId, wasShown: download.read() !== null }),
  });
  download.subscribe(() => seen.push(download.read()));
  return { packs, download, seen, arrived };
}

describe('the download', () => {
  beforeEach(() => setErrorReporter(() => {}));
  afterEach(() => setErrorReporter(null));

  it('shows how far it is, and puts the model to work before it says that nothing is on its way', async () => {
    const { packs, download, seen, arrived } = begin();
    const done = download.start(E4B);
    packs.running().onProgress(1000, 4000);
    assert.deepEqual(download.read(), { packId: E4B, doneBytes: 1000, totalBytes: 4000, isPaused: false, fault: null });
    packs.running().finish();
    await done;
    assert.deepEqual(arrived, [{ packId: E4B, wasShown: true }]);
    assert.equal(seen.at(-1), null);
  });

  it('stands still at a pause and goes on from there', async () => {
    const { packs, download, arrived } = begin();
    const first = download.start(E4B);
    packs.running().onProgress(1000, 4000);
    download.pause();
    await first;
    assert.deepEqual(download.read(), { packId: E4B, doneBytes: 1000, totalBytes: 4000, isPaused: true, fault: null });
    assert.deepEqual(arrived, []);

    download.goOn();
    assert.equal(download.read()?.isPaused, false);
    assert.equal(download.read()?.doneBytes, 1000);
    packs.running().finish();
    await new Promise(setImmediate);
    assert.equal(download.read(), null);
    assert.equal(arrived.length, 1);
  });

  it('says why it stands still when it breaks', async () => {
    const { packs, download } = begin();
    const done = download.start(E4B);
    packs.running().fail({ state: 'failed', failure: 'network', received: 700 });
    await done;
    const { isPaused, fault, doneBytes } = download.read() ?? {};
    assert.deepEqual([isPaused, fault, doneBytes], [true, 'network', 700]);
  });

  it('finds what an earlier visit left half done', async () => {
    const { download } = begin(createFakePacks({ states: [[E4B, { state: 'paused', received: 5, total: 50 }]] }));
    await new Promise(setImmediate);
    assert.deepEqual(download.read(), { packId: E4B, doneBytes: 5, totalBytes: 50, isPaused: true, fault: null });
    download.forget(E4B);
    assert.equal(download.read(), null);
  });

  it('has one file on its way at a time', async () => {
    const { packs, download } = begin();
    const first = download.start(E4B);
    const second = download.start(B12);
    await first;
    assert.equal(download.read()?.packId, B12);
    packs.running().finish();
    await second;
    assert.equal(download.read(), null);
  });
});

const at = (packId: string) => ({ connectionId: 'here', model: fileModel(packId) });

describe('a file that has arrived or goes', () => {
  const device = fakeView({ provider: 'device', id: 'here' });

  it('becomes the tutor when there is none, with a connection of its own', async () => {
    const connections = createFakeConnections();
    await takeInUse({ connections, packs: createFakePacks() }, modelOf(E4B));
    const { tutor, fast, advanced } = await connections.roles();
    const [made] = await connections.list();
    assert.deepEqual(tutor, { connectionId: made?.id, model: fileModel(E4B) });
    assert.deepEqual([fast, advanced], [null, null]);
  });

  it('takes the place of another file, and leaves a tutor at a provider alone', async () => {
    const onDevice = createFakeConnections({ connections: [device], roles: { tutor: at(E4B) } });
    await takeInUse({ connections: onDevice, packs: createFakePacks() }, modelOf(B12));
    assert.deepEqual((await onDevice.roles()).tutor, at(B12));

    const cloud = fakeView({ provider: 'anthropic' });
    const tutor = { connectionId: cloud.id, model: 'claude-sonnet-5-6' };
    const atProvider = createFakeConnections({ connections: [cloud], roles: { tutor } });
    await takeInUse({ connections: atProvider, packs: createFakePacks() }, modelOf(E4B));
    assert.deepEqual((await atProvider.roles()).tutor, tutor);
  });

  it('gives its role to the file that stays, and the engine stays with it', async () => {
    const connections = createFakeConnections({ connections: [device], roles: { tutor: at(B12), advanced: at(B12) } });
    const packs = createFakePacks({ here: [E4B, B12] });
    await removeFile({ connections, packs }, modelOf(B12));
    assert.deepEqual(packs.removed, [B12]);
    const { tutor, advanced } = await connections.roles();
    assert.deepEqual([tutor, advanced], [at(E4B), at(E4B)]);
  });

  it('takes the engine and the connection with it when it was the last one', async () => {
    const connections = createFakeConnections({ connections: [device], roles: { tutor: at(E4B) } });
    const packs = createFakePacks({ here: [E4B] });
    await removeFile({ connections, packs }, modelOf(E4B));
    assert.deepEqual(packs.removed, [E4B, 'engine-litert']);
    assert.deepEqual(await connections.list(), []);
    assert.equal((await connections.roles()).tutor, null);
  });

  it('leaves no role behind, although the device is not listed any more without a file', async () => {
    const connections = createFakeConnections({ connections: [device], roles: { tutor: at(E4B) } });
    const packs = createFakePacks({ here: [E4B] });
    const list = async () => ((await packs.state(E4B)).state === 'absent' ? [] : connections.list());
    await removeFile({ connections: { ...connections, list }, packs }, modelOf(E4B));
    assert.equal((await connections.roles()).tutor, null);
  });
});
