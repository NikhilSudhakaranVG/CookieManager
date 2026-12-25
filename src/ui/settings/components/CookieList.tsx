/**
 * Copyright (c) 2017-2022 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import * as React from 'react';
import { connect } from 'react-redux';
import { Dispatch } from 'redux';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cadLog, getSetting } from '../../../services/Libs';
import { SettingID } from '../../../typings/Global';
import { ReduxAction } from '../../../typings/ReduxConstants';
import IconButton from '../../common_components/IconButton';

interface CookieEntry extends browser.cookies.Cookie {
  formattedSize: string;
}

interface WebsiteGroup {
  domain: string;
  cookies: CookieEntry[];
  cookieCount: number;
  totalSize: number;
  formattedTotalSize: string;
  expanded: boolean;
}

interface SortState {
  sortBy: 'name' | 'size';
  sortOrder: 'asc' | 'desc';
  withinGroupSortBy: 'name' | 'size';
  withinGroupSortOrder: 'asc' | 'desc';
}

interface OwnProps {
  style?: React.CSSProperties;
}

interface StateProps {
  debug: boolean;
}

interface DispatchProps {}

type CookieListProps = OwnProps & StateProps & DispatchProps;

class CookieList extends React.Component<CookieListProps> {
  public state = {
    cookies: [] as CookieEntry[],
    groups: [] as WebsiteGroup[],
    searchTerm: '',
    sortBy: 'name' as 'name' | 'size',
    sortOrder: 'asc' as 'asc' | 'desc',
    withinGroupSortBy: 'name' as 'name' | 'size',
    withinGroupSortOrder: 'asc' as 'asc' | 'desc',
    expandedGroups: new Set<string>(),
    loading: true,
    error: '',
  };

  public async componentDidMount() {
    await this.loadCookies();
  }

  /** Estimates cookie size based on name + value length (WebExtension API does not expose size). */
  private estimateCookieSize(cookie: browser.cookies.Cookie): number {
    return (cookie.name.length + cookie.value.length) * 2; // UTF-16 bytes
  }

  /** Formats bytes into a human-readable string. */
  private formatSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /** Fetches all cookies from all cookie stores and groups them by domain. */
  public async loadCookies(): Promise<void> {
    const { debug } = this.props;
    try {
      const cookieStores = (await browser.cookies.getAllCookieStores()) || [];
      const allCookies: CookieEntry[] = [];

      for (const store of cookieStores) {
        try {
          const storeCookies = await browser.cookies.getAll({
            storeId: store.id,
          });
          storeCookies.forEach((c) => {
            const size = this.estimateCookieSize(c);
            allCookies.push({
              ...c,
              formattedSize: this.formatSize(size),
            } as CookieEntry);
          });
        } catch (e) {
          cadLog(
            {
              msg: `CookieList.loadCookies: Failed to fetch cookies for store ${store.id}.`,
              type: 'warn',
              x: e,
            },
            debug,
          );
        }
      }

      this.setState({ cookies: allCookies, loading: false });
      this.buildGroups(allCookies);
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      cadLog(
        {
          msg: 'CookieList.loadCookies: Failed to fetch cookies.',
          type: 'error',
          x: e,
        },
        true,
      );
      this.setState({ error: errMsg, loading: false });
    }
  }

  /** Builds website groups from the flat cookie list. */
  public buildGroups(cookies: CookieEntry[]): void {
    const domainMap = new Map<string, CookieEntry[]>();
    for (const cookie of cookies) {
      const domain = cookie.domain || '';
      const existing = domainMap.get(domain) || [];
      existing.push(cookie);
      domainMap.set(domain, existing);
    }

    const groups: WebsiteGroup[] = Array.from(domainMap.entries()).map(
      ([domain, cookies]) => {
        const totalSize = cookies.reduce((sum, c) => sum + this.estimateCookieSize(c), 0);
        return {
          domain,
          cookies,
          cookieCount: cookies.length,
          totalSize,
          formattedTotalSize: this.formatSize(totalSize),
          expanded: true,
        };
      },
    );

    this.applySortAndSearch(groups);
  }

  /** Applies current sort, search, and expansion state to groups. */
  public applySortAndSearch(groups: WebsiteGroup[]): void {
    const {
      searchTerm,
      sortBy,
      sortOrder,
      withinGroupSortBy,
      withinGroupSortOrder,
      expandedGroups,
    } = this.state;
    const searchLower = searchTerm.toLowerCase().trim();

    // Filter groups by search term (domain match OR any cookie name match)
    let filtered = groups.filter((g) => {
      if (!searchLower) return true;
      const domainMatch = g.domain.toLowerCase().includes(searchLower);
      const cookieMatch = g.cookies.some(
        (c) => c.name.toLowerCase().includes(searchLower),
      );
      return domainMatch || cookieMatch;
    });

    // Sort groups
    filtered.sort((a, b) => {
      if (sortBy === 'name') {
        const cmp = a.domain.localeCompare(b.domain);
        return sortOrder === 'asc' ? cmp : -cmp;
      } else {
        const cmp = a.totalSize - b.totalSize;
        return sortOrder === 'asc' ? cmp : -cmp;
      }
    });

    // Sort cookies within each group and compute displayed counts
    const result: WebsiteGroup[] = filtered.map((g) => {
      let sortedCookies = [...g.cookies];
      sortedCookies.sort((a, b) => {
        if (withinGroupSortBy === 'name') {
          const cmp = a.name.localeCompare(b.name);
          return withinGroupSortOrder === 'asc' ? cmp : -cmp;
        } else {
          const cmp = this.estimateCookieSize(a) - this.estimateCookieSize(b);
          return withinGroupSortOrder === 'asc' ? cmp : -cmp;
        }
      });

      const expanded =
        expandedGroups.has(g.domain) ||
        (searchLower && !expandedGroups.has(g.domain));

      return {
        ...g,
        cookies: sortedCookies,
        expanded,
      };
    });

    this.setState({ groups: result });
  }

  /** Toggles expansion of a website group. */
  public toggleGroup(domain: string): void {
    const { expandedGroups } = this.state;
    const next = new Set(expandedGroups);
    if (next.has(domain)) {
      next.delete(domain);
    } else {
      next.add(domain);
    }
    this.setState({ expandedGroups: next });
  }

  /** Expands all groups. */
  public expandAll(): void {
    const { groups } = this.state;
    const next = new Set<string>();
    groups.forEach((g) => next.add(g.domain));
    this.setState({ expandedGroups: next });
  }

  /** Collapses all groups. */
  public collapseAll(): void {
    this.setState({ expandedGroups: new Set<string>() });
  }

  /** Handles search input changes. */
  public handleSearchChange(e: React.ChangeEvent<HTMLInputElement>): void {
    this.setState({ searchTerm: e.target.value }, () => {
      this.applySortAndSearch(this.state.groups);
    });
  }

  /** Clears the search field. */
  public clearSearch(): void {
    this.setState({ searchTerm: '' }, () => {
      this.applySortAndSearch(this.state.groups);
    });
  }

  /** Toggles group sort field. */
  public toggleGroupSort(field: 'name' | 'size'): void {
    this.setState((prev) => {
      if (prev.sortBy === field) {
        return {
          sortBy: field,
          sortOrder: prev.sortOrder === 'asc' ? 'desc' : 'asc',
        };
      }
      return { sortBy: field, sortOrder: 'asc' };
    }, () => {
      this.applySortAndSearch(this.state.groups);
    });
  }

  /** Toggles within-group sort field. */
  public toggleWithinGroupSort(field: 'name' | 'size'): void {
    this.setState((prev) => {
      if (prev.withinGroupSortBy === field) {
        return {
          withinGroupSortBy: field,
          withinGroupSortOrder:
            prev.withinGroupSortOrder === 'asc' ? 'desc' : 'asc',
        };
      }
      return { withinGroupSortBy: field, withinGroupSortOrder: 'asc' };
    }, () => {
      this.applySortAndSearch(this.state.groups);
    });
  }

  /** Refreshes the cookie list. */
  public refresh(): void {
    this.setState({ loading: true, error: '' }, () => {
      this.loadCookies();
    });
  }

  public render() {
    const {
      cookies,
      groups,
      searchTerm,
      sortBy,
      sortOrder,
      withinGroupSortBy,
      withinGroupSortOrder,
      loading,
      error,
    } = this.state;
    const { debug } = this.props;

    const totalCookies = cookies.length;
    const totalSize = cookies.reduce(
      (sum, c) => sum + this.estimateCookieSize(c),
      0,
    );
    const groupCount = groups.length;

    if (loading) {
      return (
        <div className="alert alert-info" role="alert">
          {browser.i18n.getMessage('cookieListLoadingText')}
        </div>
      );
    }

    if (error) {
      return (
        <div className="alert alert-danger" role="alert">
          {browser.i18n.getMessage('cookieListErrorText', [error])}
          <br />
          <IconButton
            className="btn-primary"
            iconName="sync"
            onClick={() => this.refresh()}
            title={browser.i18n.getMessage('refreshText')}
            text={browser.i18n.getMessage('refreshText')}
          />
        </div>
      );
    }

    const groupSortIcon =
      sortOrder === 'asc' ? 'sort-alpha-up' : 'sort-alpha-down';
    const groupSizeIcon =
      sortOrder === 'asc' ? 'sort-amount-up' : 'sort-amount-down';
    const withinSortIcon =
      withinGroupSortOrder === 'asc' ? 'sort-alpha-up' : 'sort-alpha-down';
    const withinSizeIcon =
      withinGroupSortOrder === 'asc' ? 'sort-amount-up' : 'sort-amount-down';

    return (
      <div className="container-fluid">
        <h1>{browser.i18n.getMessage('cookieListTitleText')}</h1>
        <br />

        {/* Toolbar: Search + Controls */}
        <div className="row mb-3">
          <div className="col-12 col-md-8">
            <div className="input-group">
              <div className="input-group-prepend">
                <span className="input-group-text">
                  <i className="fas fa-search" />
                </span>
              </div>
              <input
                type="text"
                className="form-control"
                placeholder={browser.i18n.getMessage('cookieListSearchPlaceholder')}
                value={searchTerm}
                onChange={(e) => this.handleSearchChange(e)}
              />
              {searchTerm && (
                <div className="input-group-append">
                  <button
                    className="btn btn-outline-secondary"
                    type="button"
                    onClick={() => this.clearSearch()}
                    title={browser.i18n.getMessage('clearSearchText')}
                  >
                    <FontAwesomeIcon icon="times" />
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="col-12 col-md-4 d-flex justify-content-end align-items-center mt-2 mt-md-0">
            <button
              className="btn btn-sm btn-outline-secondary mr-2 mb-2"
              onClick={() => this.expandAll()}
              title={browser.i18n.getMessage('expandAllText')}
            >
              {browser.i18n.getMessage('expandAllText')}
            </button>
            <button
              className="btn btn-sm btn-outline-secondary mr-2 mb-2"
              onClick={() => this.collapseAll()}
              title={browser.i18n.getMessage('collapseAllText')}
            >
              {browser.i18n.getMessage('collapseAllText')}
            </button>
            <button
              className="btn btn-sm btn-outline-primary mb-2"
              onClick={() => this.refresh()}
              title={browser.i18n.getMessage('refreshText')}
            >
              <FontAwesomeIcon icon="sync" />{' '}
              {browser.i18n.getMessage('refreshText')}
            </button>
          </div>
        </div>

        {/* Summary stats */}
        <div className="row mb-3">
          <div className="col-12 col-md-4">
            <div className="card bg-light">
              <div className="card-body">
                <h5 className="card-title">
                  {browser.i18n.getMessage('cookieListTotalWebsitesText', [
                    groupCount.toString(),
                  ])}
                </h5>
                <p className="card-text">
                  {browser.i18n.getMessage('cookieListTotalCookiesText', [
                    totalCookies.toString(),
                  ])}
                </p>
              </div>
            </div>
          </div>
          <div className="col-12 col-md-4">
            <div className="card bg-light">
              <div className="card-body">
                <h5 className="card-title">
                  {browser.i18n.getMessage('cookieListTotalSizeText', [
                    this.formatSize(totalSize),
                  ])}
                </h5>
              </div>
            </div>
          </div>
          <div className="col-12 col-md-4">
            <div className="card bg-light">
              <div className="card-body">
                <h5 className="card-title">
                  {browser.i18n.getMessage('cookieListStoreCountText', [
                    new Set(cookies.map((c) => c.storeId)).size.toString(),
                  ])}
                </h5>
                <p className="card-text">
                  {browser.i18n.getMessage('cookieListCookieStoresText')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sort controls */}
        <div className="row mb-3">
          <div className="col-12 col-md-12">
            <div className="btn-group btn-group-toggle d-flex flex-wrap">
              <button
                className={`btn btn-outline-secondary btn-sm ${
                  sortBy === 'name' ? 'active' : ''
                }`}
                onClick={() => this.toggleGroupSort('name')}
                title={browser.i18n.getMessage('sortByWebsiteText')}
              >
                <FontAwesomeIcon
                  icon={
                    sortBy === 'name'
                      ? (sortOrder === 'asc'
                          ? 'sort-alpha-up'
                          : 'sort-alpha-down')
                      : 'sort-alpha-down'
                  }
                />{' '}
                {browser.i18n.getMessage('sortByWebsiteText')}
                {' '}
                <span
                  className={`sort-indicator ${sortOrder === 'asc' ? 'asc' : 'desc'}`}
                >
                  {sortOrder === 'asc' ? '▲' : '▼'}
                </span>
              </button>
              <button
                className={`btn btn-outline-secondary btn-sm ${
                  sortBy === 'size' ? 'active' : ''
                }`}
                onClick={() => this.toggleGroupSort('size')}
                title={browser.i18n.getMessage('sortBySizeText')}
              >
                <FontAwesomeIcon
                  icon={
                    sortBy === 'size'
                      ? (sortOrder === 'asc'
                          ? 'sort-amount-up'
                          : 'sort-amount-down')
                      : 'sort-amount-down'
                  }
                />{' '}
                {browser.i18n.getMessage('sortBySizeText')}
                {' '}
                <span
                  className={`sort-indicator ${sortOrder === 'asc' ? 'asc' : 'desc'}`}
                >
                  {sortOrder === 'asc' ? '▲' : '▼'}
                </span>
              </button>
            </div>
            <div className="mt-2 mt-md-0 d-flex align-items-center">
              <span className="text-muted small mr-2">
                {browser.i18n.getMessage('withinGroupSortText', [
                  withinGroupSortBy === 'name'
                    ? browser.i18n.getMessage('sortByCookieNameText')
                    : browser.i18n.getMessage('sortByCookieSizeText'),
                ])}
              </span>
              {' '}
              <button
                className="btn btn-sm btn-outline-secondary"
                onClick={() =>
                  this.toggleWithinGroupSort(
                    withinGroupSortBy === 'name' ? 'size' : 'name',
                  )
                }
                title={browser.i18n.getMessage('toggleWithinGroupSortText')}
              >
                <FontAwesomeIcon icon="random" />
              </button>
            </div>
          </div>
        </div>

        {/* Cookie groups */}
        <div className="row">
          <div className="col-12">
            {groupCount === 0 ? (
              <div className="alert alert-warning" role="alert">
                {browser.i18n.getMessage('cookieListNoCookiesFoundText')}
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.domain} className="mb-3">
                  <div
                    className="card"
                    style={{
                      borderLeft: `4px solid ${
                        group.expanded ? '#007bff' : '#6c757d'
                      }`,
                    }}
                  >
                    <div
                      className="card-header"
                      style={{
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.75rem 1rem',
                        flexWrap: 'wrap',
                      }}
                      onClick={() => this.toggleGroup(group.domain)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          minWidth: '0',
                        }}
                      >
                        <span
                          className={
                            group.expanded
                              ? 'expand-icon mr-2 text-primary'
                              : 'expand-icon mr-2 text-muted'
                          }
                          style={{ userSelect: 'none', fontSize: '0.9rem' }}
                        >
                          {group.expanded ? '▼' : '▶'}
                        </span>
                        <strong
                          style={{
                            fontSize: '1rem',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: 'inline-block',
                            maxWidth: '60%',
                          }}
                        >
                          {browser.i18n.getMessage('cookieListWebsiteLabel', [
                            group.domain,
                          ])}
                        </strong>
                      </div>
                      <div
                        className="text-muted small ml-auto mt-1 mt-md-0"
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        {browser.i18n.getMessage('cookieListGroupStatsText', [
                          group.cookieCount.toString(),
                          group.formattedTotalSize,
                        ])}
                      </div>
                    </div>
                    {group.expanded && (
                      <div className="card-body p-0">
                        <div className="table-responsive">
                          <table className="table table-sm table-hover mb-0">
                            <thead className="thead-light">
                              <tr>
                                <th style={{ width: '30%', minWidth: '150px' }}>
                                  <button
                                    className="btn btn-link btn-sm text-dark p-0"
                                    onClick={() =>
                                      this.toggleWithinGroupSort('name')
                                    }
                                    title={browser.i18n.getMessage(
                                      'sortByCookieNameText',
                                    )}
                                  >
                                    {browser.i18n.getMessage(
                                      'cookieListCookieNameHeader',
                                    )}
                                    {' '}
                                    {withinGroupSortBy === 'name' ? (
                                      withinGroupSortOrder === 'asc'
                                        ? '▲'
                                        : '▼'
                                    ) : (
                                      '↕'
                                    )}
                                  </button>
                                </th>
                                <th
                                  style={{
                                    width: '15%',
                                    minWidth: '80px',
                                  }}
                                  className="text-center"
                                >
                                  <button
                                    className="btn btn-link btn-sm text-dark p-0"
                                    onClick={() =>
                                      this.toggleWithinGroupSort('size')
                                    }
                                    title={browser.i18n.getMessage(
                                      'sortByCookieSizeText',
                                    )}
                                  >
                                    {browser.i18n.getMessage(
                                      'cookieListCookieSizeHeader',
                                    )}
                                    {' '}
                                    {withinGroupSortBy === 'size' ? (
                                      withinGroupSortOrder === 'asc'
                                        ? '▲'
                                        : '▼'
                                    ) : (
                                      '↕'
                                    )}
                                  </button>
                                </th>
                                <th
                                  style={{
                                    width: '10%',
                                    minWidth: '70px',
                                  }}
                                  className="text-center"
                                >
                                  {browser.i18n.getMessage(
                                    'cookieListSecureHeader',
                                  )}
                                </th>
                                <th
                                  style={{
                                    width: '10%',
                                    minWidth: '70px',
                                  }}
                                  className="text-center"
                                >
                                  {browser.i18n.getMessage(
                                    'cookieListSessionHeader',
                                  )}
                                </th>
                                <th style={{ width: '20%', minWidth: '100px' }}>
                                  {browser.i18n.getMessage(
                                    'cookieListPathHeader',
                                  )}
                                </th>
                                <th
                                  style={{
                                    width: '15%',
                                    minWidth: '80px',
                                  }}
                                  className="text-right"
                                >
                                  {browser.i18n.getMessage(
                                    'cookieListActionsHeader',
                                  )}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {group.cookies.map((cookie) => (
                                <tr
                                  key={`${group.domain}-${cookie.name}-${cookie.path}`}
                                >
                                  <td>
                                    <span
                                      title={cookie.name}
                                      style={{
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        display: 'block',
                                        maxWidth: '200px',
                                      }}
                                    >
                                      {cookie.name.length > 40
                                        ? cookie.name.slice(0, 37) + '...'
                                        : cookie.name}
                                    </span>
                                  </td>
                                  <td className="text-center">
                                    {cookie.formattedSize}
                                  </td>
                                  <td className="text-center">
                                    {cookie.secure ? (
                                      <span className="text-success">
                                        <FontAwesomeIcon
                                          icon="check"
                                          size="sm"
                                        />
                                      </span>
                                    ) : (
                                      <span className="text-muted">
                                        <FontAwesomeIcon
                                          icon="times"
                                          size="sm"
                                        />
                                      </span>
                                    )}
                                  </td>
                                  <td className="text-center">
                                    {cookie.session ? (
                                      <span className="text-info">
                                        <FontAwesomeIcon
                                          icon="clock"
                                          size="sm"
                                        />
                                      </span>
                                    ) : (
                                      <span className="text-muted">
                                        <FontAwesomeIcon
                                          icon="times"
                                          size="sm"
                                        />
                                      </span>
                                    )}
                                  </td>
                                  <td>
                                    <span
                                      title={cookie.path}
                                      style={{
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        display: 'block',
                                        maxWidth: '180px',
                                      }}
                                    >
                                      {cookie.path.length > 25
                                        ? cookie.path.slice(0, 22) + '...'
                                        : cookie.path}
                                    </span>
                                  </td>
                                  <td className="text-right">
                                    <IconButton
                                      className="btn-outline-danger btn-sm"
                                      iconName="trash"
                                      onClick={() => {
                                        this.removeCookie(cookie);
                                      }}
                                      title={browser.i18n.getMessage(
                                        'cookieListRemoveCookieText',
                                      )}
                                      text={browser.i18n.getMessage(
                                        'cookieListRemoveText',
                                      )}
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {debug && (
          <div className="mt-3 alert alert-secondary">
            <small>
              <strong>Debug:</strong> {totalCookies} cookies across{' '}
              {groupCount} website(s)
            </small>
          </div>
        )}
      </div>
    );
  }

  /** Removes a single cookie. */
  public async removeCookie(cookie: browser.cookies.Cookie): Promise<void> {
    const { debug } = this.props;
    try {
      const url = `http${cookie.secure ? 's' : ''}://${
        cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain
      }${cookie.path}`;
      await browser.cookies.remove({
        url,
        name: cookie.name,
        storeId: cookie.storeId,
      });
      cadLog(
        {
          msg: `CookieList.removeCookie: Removed ${cookie.name} from ${cookie.domain}.`,
        },
        debug,
      );
      // Refresh the list
      this.setState({ loading: true, error: '' }, () => {
        this.loadCookies();
      });
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      cadLog(
        {
          msg: 'CookieList.removeCookie: Failed to remove cookie.',
          type: 'error',
          x: e,
        },
        true,
      );
      this.setState({ error: errMsg });
    }
  }
}

const mapStateToProps = (state: State) => {
  return {
    debug: getSetting(state, SettingID.DEBUG_MODE) as boolean,
  };
};

const mapDispatchToProps = (dispatch: Dispatch<ReduxAction>) => ({});

export default connect(mapStateToProps, mapDispatchToProps)(CookieList);
