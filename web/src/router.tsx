import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
} from '@tanstack/react-router';
import { lazy, Suspense, type ReactNode } from 'react';
import { readSearch } from './prototype/query';
import { TOP, type Choice } from './prototype/reports';
import { AnalysisHome } from './screens/AnalysisHome';
import { Codes } from './screens/Codes';
import { DataStatus } from './screens/DataStatus';
import { Help } from './screens/Help';
import { Page } from './screens/Page';
import { Presets } from './screens/Presets';
import { Shell } from './screens/Shell';
import { Workspace } from './screens/Workspace';
import { Empty } from './ui/Status';

const root = createRootRoute({
  component: Shell,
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

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((one) => one === value);
/** A code in the address may look like a number. */
const code = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;

/** The settings in the address, so that a report can be shared as a link. Wrong ones are ignored. */
export function readChoice(search: Record<string, unknown>): Partial<Choice> {
  const choice = {
    reporter: code(search.reporter),
    flow: oneOf(search.flow, ['import', 'export']),
    partners: oneOf(search.partners, ['extra_eu', 'intra_eu', 'all']),
    measure: oneOf(search.measure, ['qty_tonnes', 'value_eur']),
    product: code(search.product),
    partner: code(search.partner),
    heading: code(search.heading),
    top: oneOf(code(search.top), TOP),
  };
  return Object.fromEntries(Object.entries(choice).filter(([, value]) => value !== undefined));
}

const screen = <Path extends string>(path: Path, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => root, path, component });

// Loaded when needed: they bring the charts and the grid.
const Home = lazy(() => import('./screens/Home'));
const Report = lazy(() => import('./screens/Report'));
const Explorer = lazy(() => import('./screens/Explorer'));

const HomeScreen = () => (
  <Suspense>
    <Home />
  </Suspense>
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
    <Suspense>
      <Explorer key={JSON.stringify(query)} search={query} />
    </Suspense>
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
  screen('/analysis', AnalysisHome),
  reportRoute,
  screen('/workspace', Workspace),
  screen('/presets', Presets),
  screen('/codes', Codes),
  screen('/status', DataStatus),
  screen('/help', Help),
  // Phase 1's browser checks, until the app itself does all of this.
  createRoute({
    getParentRoute: () => root,
    path: '/checks',
    component: lazyRouteComponent(() => import('./feasibility/FeasibilityPage'), 'FeasibilityPage'),
  }),
]);

export const router = createRouter({ routeTree: routes, scrollRestoration: true });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
