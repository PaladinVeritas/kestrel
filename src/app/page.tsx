import { getPublicSupportConfig } from '@/lib/supportConfig';
import { WelcomePage } from '@/components/WelcomePage';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const { supportUrl, supportLabel, sponsor } = getPublicSupportConfig();

  return (
    <WelcomePage
      supportUrl={supportUrl}
      supportLabel={supportLabel}
      sponsor={sponsor}
    />
  );
}
