import type { Metadata } from 'next';
import { EvidenceBoardWorkspace } from '@/components/EvidenceBoardWorkspace';

export const metadata: Metadata = {
  title: 'Workspace — Kestrel',
  description:
    'Federated 25-source OSINT, archive, FOIA & evidence whiteboard workspace.',
};

export default function AppWorkspacePage() {
  return <EvidenceBoardWorkspace />;
}
