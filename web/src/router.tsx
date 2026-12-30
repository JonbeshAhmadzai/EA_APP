import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Navigate,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { lazy, Suspense, type ReactNode } from 'react';
import { ACCOUNTS, useAccount, useRight, type Right } from './accounts/account';
import { readSearch } from './reports/query';
import { readChoice } from './reports/reports';
import { ActivityLog } from './screens/ActivityLog';
import { AnalysisHome } from './screens/AnalysisHome';
import { Codes } from './screens/Codes';
import { DataStatus } from './screens/DataStatus';
import { Help } from './screens/Help';
import { Page } from './screens/Page';
import { People } from './screens/People';
import { Presets } from './screens/Presets';
import { Shell } from './screens/Shell';
import { SignIn } from './screens/SignIn';
import { Splash } from './screens/Splash';
import { Workspace } from './screens/Workspace';
import { Button } from './ui/Button';
import { Empty } from './ui/Status';

/** Everything is inside the frame of the app, except signing in. */
function Frame() {
  const path = useRouterState({ select: ({ location }) => location.pathname });
  const status = useAccount((account) => account.status);
  if (!ACCOUNTS) return path === '/login' ? <Outlet /> : <Shell />;
  if (status === 'checking') return <Splash />;
  // At any address, so that after signing in the page is there that was asked for.
  if (status === 'out') return <SignIn />;
  return path === '/login' ? <Navigate to="/" replace /> : <Shell />;
}

const root = createRootRoute({
  component: Frame,
  notFoundComponent: () => (
    <Page title="Page not found">
      <Empty
        title="There is nothing at this address"
        action={
          <Link to="/" className="text-accent underline underline-offset-2">
            Go to Home
          </Link>
        }
      >
        The address may be old or mistyped.
      </Empty>
    </Page>
  ),
});

const screen = <Path extends string>(path: Path, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => root, path, component });

/** A page that not every level has. */
function Only({ right, children }: { right: Right; children: ReactNode }) {
  return useRight(right) ? (
    children
  ) : (
    <Page title="Not part of your access level">
      <Empty
        title="Ask an admin if you need this page"
        action={
          <Link to="/" className="text-accent underline underline-offset-2">
            Go to Home
          </Link>
        }
      >
        Your level can read the reports.
      </Empty>
    </Page>
  );
}

// Loaded when needed: they bring the charts and the grid.
const Home = lazy(() => import('./screens/Home'));
const Report = lazy(() => import('./screens/Report'));
const Explorer = lazy(() => import('./screens/Explorer'));
const GetData = lazy(() => import('./screens/GetData'));
const MyFile = lazy(() => import('./screens/MyFile'));

const HomeScreen = () => (
  <Suspense>
    <Home />
  </Suspense>
);

const GetDataScreen = () => (
  <Only right="work">
    <Suspense>
      <GetData />
    </Suspense>
  </Only>
);
const MyFileScreen = () => (
  <Only right="work">
    <Suspense>
      <MyFile />
    </Suspense>
  </Only>
);
const PeopleScreen = () => (
  <Only right="manage">
    <People />
  </Only>
);
const ActivityScreen = () => (
  <Only right="manage">
    <ActivityLog />
  </Only>
);

const explorerRoute = createRoute({
  getParentRoute: () => root,
  path: '/explorer',
  validateSearch: readSearch,
  component: ExplorerScreen,
});

function ExplorerScreen() {
  const search: unknown = explorerRoute.useSearch();
  const query = readSearch(search as Record<string, unknown>);
  return (
    <Only right="work">
      <Suspense>
        <Explorer key={JSON.stringify(query)} search={query} />
      </Suspense>
    </Only>
  );
}

const reportRoute = createRoute({
  getParentRoute: () => root,
  path: '/analysis/$report',
  validateSearch: readChoice,
  component: ReportScreen,
});

function ReportScreen() {
  // With TypeScript 6, the router types both as `any`.
  const params: unknown = reportRoute.useParams();
  const search: unknown = reportRoute.useSearch();
  return (
    <Suspense>
      <Report
        id={(params as { report: string }).report}
        settings={readChoice(search as Record<string, unknown>)}
      />
    </Suspense>
  );
}

const routes = root.addChildren([
  screen('/', HomeScreen),
  explorerRoute,
  screen('/extract', GetDataScreen),
  screen('/analysis', AnalysisHome),
  screen('/analysis/file', MyFileScreen),
  reportRoute,
  screen('/workspace', Workspace),
  screen('/presets', Presets),
  screen('/codes', Codes),
  screen('/status', DataStatus),
  screen('/help', Help),
  screen('/people', PeopleScreen),
  screen('/activity', ActivityScreen),
  screen('/login', SignIn),
]);

/** For example when a tab was open for so long that the files of its version are gone. */
const Failed = () => (
  <Page title="This page could not be opened">
    <Empty
      title="Reload the app"
      action={
        <Button
          look="primary"
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload
        </Button>
      }
    >
      There may be a newer version. What you saved in your workspace is kept.
    </Empty>
  </Page>
);

export const router = createRouter({
  routeTree: routes,
  scrollRestoration: true,
  defaultErrorComponent: Failed,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
