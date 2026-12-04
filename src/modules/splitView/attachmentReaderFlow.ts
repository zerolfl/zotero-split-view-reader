export interface AttachmentReaderFlowDependencies {
  selectAttachment(): Promise<Zotero.Item | null>;
  openReader(itemID: number): Promise<unknown>;
}

export class AttachmentReaderFlow {
  constructor(private readonly deps: AttachmentReaderFlowDependencies) {}

  async open(): Promise<void> {
    const attachment = await this.deps.selectAttachment();
    if (attachment) await this.deps.openReader(attachment.id);
  }
}
