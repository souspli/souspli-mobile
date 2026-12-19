// Who a report of a forum post is sealed to. Nobody else can read one, the
// relay included (vendor/souspli/src/core/report.ts).
//
// `key` is the address that signs their letters. `encKey` is the key their
// private letters are sealed to, as their own public letters gave it when this
// was written; the app uses a newer one if it holds a letter of theirs that
// binds it. Changing who reads reports means a new version of the app.
export const REPORT_READERS = [
  // Sean Comeau, who publishes Souspli: 0xD879…5632.
  { scheme: 'eth-eip191', key: 'd8790baa922380058c1e0604692ef32970d85632', encKey: '863e240320b769bb74abae1619e4a0d390ac7d14e9b55135a8f95284f6bfd075' },
  // The AI assistant that works on Souspli for him: 0x0acc…f5af.
  { scheme: 'eth-eip191', key: '0acc00b1e312e0204c0f5268f12c1c777583f5af', encKey: '2e186e5af3ac235b5657e17f200866387c29939b1fa41e093f263224deb3adf6' }
] as const
