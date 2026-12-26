// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createVault, enrollDevice, newDeviceKey, sharedPart, isSealed, newRecoveryKey, normalizeRecoveryKey, open, passcodeProblem, resetPasscode, seal, unlockWithPasscode, unlockWithRecoveryKey } from '../../src/domain/vault';

const FAST = 1000; // iterations: the real default is 600,000 and is only skipped here for speed

describe('vault', () => {
  it('opens with the passcode and with the recovery key, and refuses a wrong one', async () => {
    const { record, recoveryKey, key } = await createVault('correct horse battery', null, FAST);
    const sealed = await seal(key, { text: 'a private line' });
    const byPass = await unlockWithPasscode(record, 'correct horse battery');
    const byRecovery = await unlockWithRecoveryKey(record, recoveryKey);
    expect(await open(byPass!, sealed)).toEqual({ text: 'a private line' });
    expect(await open(byRecovery!, sealed)).toEqual({ text: 'a private line' });
    expect(await unlockWithPasscode(record, 'wrong passcode here')).toBeNull();
    expect(await unlockWithRecoveryKey(record, newRecoveryKey())).toBeNull();
    expect(await unlockWithRecoveryKey(record, 'not a key')).toBeNull();
  });

  it('accepts a recovery key typed in lower case with spaces', async () => {
    const { record, recoveryKey } = await createVault('another long passcode', null, FAST);
    expect(await unlockWithRecoveryKey(record, recoveryKey.toLowerCase().replace(/-/g, ' '))).not.toBeNull();
    expect(normalizeRecoveryKey(recoveryKey)).toBe(recoveryKey);
  });

  it('a forgotten passcode is fixed with the recovery key, old passcode stops working, content stays readable', async () => {
    const { record, recoveryKey, key } = await createVault('first passcode 1', null, FAST);
    const sealed = await seal(key, 'kept');
    const next = await resetPasscode(record, { recoveryKey }, 'second passcode 2');
    expect(next).not.toBeNull();
    expect(await unlockWithPasscode(next!, 'first passcode 1')).toBeNull();
    const k2 = await unlockWithPasscode(next!, 'second passcode 2');
    expect(await open(k2!, sealed)).toBe('kept');
    expect(await unlockWithRecoveryKey(next!, recoveryKey)).not.toBeNull();
    expect(await resetPasscode(record, { recoveryKey: newRecoveryKey() }, 'third passcode 3')).toBeNull();
    expect(await resetPasscode(record, { passcode: 'nope nope nope' }, 'third passcode 3')).toBeNull();
  });

  it('sealed text is opaque, differs each time, and cannot be read or altered without the key', async () => {
    const { key } = await createVault('long enough passcode', null, FAST);
    const other = (await createVault('some other passcode', null, FAST)).key;
    const a = await seal(key, 'secret words');
    const b = await seal(key, 'secret words');
    expect(isSealed(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(a).not.toContain('secret');
    expect(await open(other, a)).toBeUndefined();
    const tampered = a.slice(0, -4) + (a.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(await open(key, tampered)).toBeUndefined();
    expect(await open(key, 'plain text')).toBeUndefined();
  });

  it('stores nothing that opens the vault on its own', async () => {
    const { record, recoveryKey } = await createVault('passcode for the test', null, FAST);
    const text = JSON.stringify(record);
    expect(text).not.toContain('passcode for the test');
    expect(text).not.toContain(recoveryKey.replace(/-/g, ''));
  });

  it('rejects weak passcodes', async () => {
    expect(passcodeProblem('short')).toMatch(/at least 8/);
    expect(passcodeProblem('12345')).toMatch(/at least 6 digits/);
    expect(passcodeProblem('111111')).toMatch(/repeated/);
    expect(passcodeProblem('123456')).toMatch(/counting/);
    expect(passcodeProblem('654321')).toMatch(/counting/);
    expect(passcodeProblem('481516')).toBeNull();
    expect(passcodeProblem('aaaaaaaaaa')).toMatch(/repeated/);
    expect(passcodeProblem('a longer passcode')).toBeNull();
    await expect(createVault('1234', null, FAST)).rejects.toThrow();
  });

  it('recovery keys are 32 characters in groups of four and unique', () => {
    const a = newRecoveryKey();
    expect(a).toMatch(/^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/);
    expect(a).not.toBe(newRecoveryKey());
  });

  it('a 6-digit PIN is tied to this device: the stored vault alone cannot be guessed against', async () => {
    const device = await newDeviceKey();
    const { record, recoveryKey, key } = await createVault('481516', device, FAST);
    const sealed = await seal(key, 'journal line');
    expect(await open((await unlockWithPasscode(record, '481516', device))!, sealed)).toBe('journal line');
    // Same record, right PIN, but no device key (a copied vault): no way in, even with the correct PIN.
    expect(await unlockWithPasscode(record, '481516', null)).toBeNull();
    expect(await unlockWithPasscode(record, '481516', await newDeviceKey())).toBeNull();
    expect(await unlockWithPasscode(record, '000000', device)).toBeNull();
    expect(await unlockWithRecoveryKey(record, recoveryKey)).not.toBeNull();
  });

  it('only the recovery-wrapped part is shared; a second device enrolls with the recovery key and its own PIN', async () => {
    const dev1 = await newDeviceKey();
    const { record, recoveryKey, key } = await createVault('481516', dev1, FAST);
    const shared = sharedPart(record);
    expect(JSON.stringify(shared)).not.toContain('byPasscode');
    expect(JSON.stringify(shared)).not.toContain('passSalt');
    const sealed = await seal(key, 'from the iPad');
    const dev2 = await newDeviceKey();
    expect(await enrollDevice(shared, 'AAAA-AAAA', '159357', dev2)).toBeNull();
    const enrolled = await enrollDevice(shared, recoveryKey, '159357', dev2);
    expect(enrolled).not.toBeNull();
    expect(await open(enrolled!.key, sealed)).toBe('from the iPad');
    const again = await unlockWithPasscode(enrolled!.record, '159357', dev2);
    expect(await open(again!, sealed)).toBe('from the iPad');
    expect(await unlockWithPasscode(enrolled!.record, '481516', dev2)).toBeNull();
  });
});
