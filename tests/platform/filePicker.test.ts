import { beforeEach, describe, expect, it, vi } from 'vitest';

const pickFiles = vi.fn();
vi.mock('@capawesome/capacitor-file-picker', () => ({ FilePicker: { pickFiles } }));

const { pickOpmlFile } = await import('../../src/platform/filePicker');

beforeEach(() => {
  pickFiles.mockReset();
});

describe('pickOpmlFile', () => {
  it('asks for one file of the OPML types, with its data', async () => {
    pickFiles.mockResolvedValue({ files: [] });
    await pickOpmlFile();
    expect(pickFiles).toHaveBeenCalledWith({
      types: ['text/x-opml', 'application/xml', 'text/xml', 'application/octet-stream'],
      limit: 1,
      readData: true,
    });
  });

  it('decodes the base64 data to bytes', async () => {
    const bytes = new Uint8Array([0x3c, 0x6f, 0x70, 0x6d, 0x6c, 0x3e, 0x00, 0xff]);
    pickFiles.mockResolvedValue({
      files: [{ name: 'feeds.opml', data: Buffer.from(bytes).toString('base64') }],
    });
    expect(await pickOpmlFile()).toEqual({ name: 'feeds.opml', bytes });
  });

  it('gives null when the user cancels', async () => {
    pickFiles.mockRejectedValue(new Error('pickFiles canceled.'));
    expect(await pickOpmlFile()).toBeNull();
  });

  it('gives null when no file or no data comes back', async () => {
    pickFiles.mockResolvedValue({ files: [] });
    expect(await pickOpmlFile()).toBeNull();
    pickFiles.mockResolvedValue({ files: [{ name: 'feeds.opml' }] });
    expect(await pickOpmlFile()).toBeNull();
  });

  it('rethrows any other failure', async () => {
    pickFiles.mockRejectedValue(new Error('Permission denied'));
    await expect(pickOpmlFile()).rejects.toThrow('Permission denied');
  });
});
