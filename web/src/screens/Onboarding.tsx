import { useNavigate } from '@tanstack/react-router';
import { monthLabel } from '../analysis/labels';
import { FIRST, LATEST } from '../data/codes';
import { useState } from 'react';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

const ONBOARDED = 'onboarded';

export function Onboarding() {
  const [open, setOpen] = useState(() => localStorage.getItem(ONBOARDED) === null);
  const navigate = useNavigate();
  const close = () => {
    localStorage.setItem(ONBOARDED, 'yes');
    setOpen(false);
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Aluminium trade of the EU, month by month"
      description={`Figures from Eurostat Comext, from ${monthLabel(FIRST)} to ${monthLabel(LATEST)}.`}
      actions={
        <>
          <Button onClick={close}>Look around first</Button>
          <Button
            look="primary"
            onClick={() => {
              close();
              void navigate({ to: '/analysis' });
            }}
          >
            Choose a report
          </Button>
        </>
      }
    >
      <dl className="space-y-3">
        <div>
          <dt className="font-semibold">Analysis has the ready-made reports</dt>
          <dd className="text-muted">
            Tables, charts and key findings that you can export to Excel.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Data explorer answers your own questions</dt>
          <dd className="text-muted">
            Pick products, countries and months. It can also extract data directly from Eurostat.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Your work stays in this browser</dt>
          <dd className="text-muted">
            Presets, notes and extracted data are saved on this computer only. Clearing the
            browser’s site data deletes them, so make a backup in Workspace now and then.
          </dd>
        </div>
      </dl>
    </Dialog>
  );
}
