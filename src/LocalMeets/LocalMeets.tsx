import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CircleLoader } from 'react-spinners';
import OptionsBar from '../Common/OptionsBar';
import {
  getMeetsRoute,
  getIndividualMeetResultsRoute,
  getLocalMeetByNameRoute,
  headers,
  localMeetStartDate,
  toRecordDate,
  wsoBoundary,
  wsoRegions,
  wsoStateNames,
} from '../Data/RoutesAndSettings';
import { handleError, isWithinWSOBoundary } from '../Utils/Utils';
import { LocalMeet, MeetResult } from '../Utils/types';
import LocalMeetResultsByWeightClass from './LocalMeetResultsByWeightClass';

const LOCAL_MEET_TYPE = 'Local (WSO) Meet';

// Prevent national/international events that happen to be within the WSO's geographic bounds from showing up.
const isLocalWSOMeet = (meet: LocalMeet): boolean =>
  Array.isArray(meet.info) &&
  meet.info.some((item) => item?.title === 'Meet Type' && item.value === LOCAL_MEET_TYPE);

function LocalMeets() {
  if (localMeetStartDate === undefined) {
    return (
      <div className="App">
        <p className="page-title">Local Meet Results</p>
        <div className="local-meets-parent">
          <p className="local-meets-empty">Local meet results are not set up for this site.</p>
        </div>
      </div>
    );
  }
  return <LocalMeetsPage startDate={localMeetStartDate} />;
}

function LocalMeetsPage({ startDate }: { startDate: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<string | undefined>();
  const [meets, setMeets] = useState<LocalMeet[]>([]);
  const [selectedMeetId, setSelectedMeetId] = useState<string>('');
  const [currentMeet, setCurrentMeet] = useState<LocalMeet | undefined>();
  const [meetResults, setMeetResults] = useState<MeetResult[]>([]);
  const [resultsStatus, setResultsStatus] = useState<string | undefined>();
  const [moreInfoLink, setMoreInfoLink] = useState<string | undefined>();
  const autoLoadMeetId = useRef(searchParams.get('meetId'));

  const fetchLocalMeetList = async (): Promise<void> => {
    setStatus('inprogress');
    try {
      const today = toRecordDate();
      const { 'content-type': _omit, ...headersWithoutContentType } = headers;
      // One request per region; the meet list endpoint takes a single region.
      const responses = await Promise.all(
        wsoRegions.map((region) => {
          const formData = new FormData();
          formData.append('event_from_date', startDate);
          formData.append('region', region);
          formData.append('event_to_date', today);
          return fetch(getMeetsRoute(200), {
            method: 'POST',
            headers: headersWithoutContentType,
            body: formData,
          });
        })
      );
      if (responses.some((response) => !response.ok)) {
        setStatus('error');
        return;
      }
      const responseData = await Promise.all(responses.map((response) => response.json()));
      const meetsById = new Map<string, LocalMeet>();
      responseData
        .flatMap((data): LocalMeet[] => data.data ?? [])
        .forEach((meet) => meetsById.set(meet.id, meet));
      const localMeets = Array.from(meetsById.values())
        .filter(isLocalWSOMeet)
        // With no boundary, every meet in the regions is listed, including ones with no geolocation.
        .filter(
          (meet: LocalMeet) =>
            !wsoBoundary ||
            (meet.geolocation && isWithinWSOBoundary(meet.geolocation.lat, meet.geolocation.lng))
        )
        .sort(
          (meetA, meetB) =>
            new Date(meetB.subtitle.split(' - ')[0]).getTime() -
            new Date(meetA.subtitle.split(' - ')[0]).getTime()
        );
      setMeets(localMeets);
      setStatus('complete');
    } catch (error) {
      handleError(error);
      setStatus('error');
    }
  };

  // "City, State" for the first part of the address that is one of wsoStateNames; undefined when none is.
  const getCityFromAddress = (address: string): string | undefined => {
    const addressParts = address.split(', ');
    const stateIndex = addressParts.findIndex((part) => wsoStateNames.includes(part));
    if (stateIndex < 0) return undefined;
    const stateName = addressParts[stateIndex];
    const cityName = stateIndex > 0 ? addressParts[stateIndex - 1] : undefined;
    return cityName ? `${cityName}, ${stateName}` : stateName;
  };

  const handleGo = async (meetId: string = selectedMeetId): Promise<void> => {
    const meet = meets.find((meetItem) => meetItem.id === meetId);
    if (!meet) return;
    setCurrentMeet(meet);
    setResultsStatus('inprogress');
    setSearchParams({ meetId: meet.id });
    try {
      // Parse the meet date from subtitle for use as the search date range.

      const today = toRecordDate();
      const toIso = (dateStr: string): string | null => {
        const date = new Date(dateStr.trim());
        return isNaN(date.getTime()) ? null : date.toISOString().split('T')[0];
      };
      const shiftDay = (iso: string, delta: number): string => {
        const date = new Date(iso);
        date.setDate(date.getDate() + delta);
        return date.toISOString().split('T')[0];
      };
      const subtitleParts = (meet.subtitle ?? '').split(' - ');
      const searchStart = toIso(shiftDay(subtitleParts[0], -1));
      const searchEnd = toIso(shiftDay(subtitleParts[1], 1));
      const nameSearchResponse = await fetch(getLocalMeetByNameRoute(meet.name), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          columns: [],
          filters: {
            date_range_start: searchStart || startDate,
            date_range_end: searchEnd || today,
            level: 1,
          },
        }),
      });
      if (!nameSearchResponse.ok) {
        setResultsStatus('error');
        return;
      }
      const nameSearchData = await nameSearchResponse.json();
      const nameSearchResults: Array<{ meet: string; action: Array<{ url: string }> }> =
        nameSearchData.data ?? [];
      const matched =
        nameSearchResults.find((result) => result.meet === meet.name) ?? nameSearchResults[0];
      const actionUrl = matched?.action?.[0]?.url;
      setMoreInfoLink(actionUrl);
      const resultsId = actionUrl?.split('/results/')[1];
      if (!resultsId) {
        setResultsStatus('error');
        return;
      }

      const response = await fetch(getIndividualMeetResultsRoute(resultsId, 400), {
        method: 'POST',
        headers,
      });
      if (!response.ok) {
        setResultsStatus('error');
        return;
      }
      const data = await response.json();
      setMeetResults(data.data ?? []);
      setResultsStatus('complete');
    } catch (error) {
      handleError(error);
      setResultsStatus('error');
    }
  };

  const handleReset = (): void => {
    setCurrentMeet(undefined);
    setMeetResults([]);
    setSelectedMeetId('');
    setResultsStatus(undefined);
    setSearchParams({});
  };

  useEffect(() => {
    fetchLocalMeetList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-trigger from URL meetId param once the meet list is loaded
  useEffect(() => {
    const meetId = autoLoadMeetId.current;
    if (meetId && status === 'complete' && meets.length > 0 && !currentMeet) {
      autoLoadMeetId.current = null;
      handleGo(meetId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, meets]);

  return (
    <div className="App">
      {status === 'complete' && meets.length > 0 && (
        <OptionsBar
          label="Select a meet: "
          selects={[
            {
              id: 'meet-select',
              name: 'Meet',
              value: selectedMeetId,
              onChange: setSelectedMeetId,
              placeholder: 'Select a meet',
              options: meets.map((meet) => ({ value: meet.id, label: meet.name })),
            },
          ]}
          buttons={[{ label: 'Go', onClick: () => handleGo(), enablement: 'onSelectionChange' }]}
          onReset={currentMeet ? handleReset : undefined}
        />
      )}
      <p className="page-title">Local Meet Results</p>

      <div className="local-meets-parent">
        {status === 'inprogress' && (
          <div className="records-viewer-loading-container">
            <CircleLoader loading={true} color="gold" />
            <span className="fetching-text">Fetching</span>
          </div>
        )}

        {status === 'error' && (
          <p className="local-meets-empty">Failed to load meets. Please try again later.</p>
        )}

        {status === 'complete' && meets.length === 0 && (
          <p className="local-meets-empty">No recent local meets found.</p>
        )}

        {status === 'complete' && !currentMeet && meets.length > 0 && (
          <ul className="local-meets-list">
            {meets.map((meet) => {
              const cityLabel = meet.address ? getCityFromAddress(meet.address) : undefined;
              return (
                <li
                  key={meet.id}
                  className="local-meet-item"
                  onClick={() => handleGo(meet.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(eventObj) => eventObj.key === 'Enter' && handleGo(meet.id)}
                >
                  <strong>
                    <span>{meet.name}</span>
                  </strong>
                  {meet.subtitle && <span className="local-meet-date">{meet.subtitle}</span>}
                  {cityLabel && (
                    <>
                      {' '}
                      &bull; <span className="local-meet-address">{cityLabel}</span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {currentMeet && (
          <>
            <div className="local-meet-selected-header">
              <strong>{currentMeet.name}</strong>
              {currentMeet.subtitle && (
                <span className="local-meet-date">{currentMeet.subtitle}</span>
              )}
              <span className="local-meet-full-results-link">
                <a
                  className="common-text-link"
                  target="_blank"
                  rel="noreferrer"
                  href={moreInfoLink}
                >
                  Full Results from USAW &gt;&gt;
                </a>
              </span>
              <p className="common-fine-print">
                Not all event results include athlete age groups. To deep dive on a specific age
                group, use the{' '}
                <a href="/" className="common-text-link">
                  Records Explorer page
                </a>
                .
              </p>
            </div>

            {resultsStatus === 'inprogress' && (
              <div className="records-viewer-loading-container">
                <CircleLoader loading={true} color="gold" />
                <span className="fetching-text">Fetching</span>
              </div>
            )}

            {resultsStatus === 'error' && (
              <p className="local-meets-empty">Failed to load results. Please try again.</p>
            )}

            {resultsStatus === 'complete' && meetResults.length === 0 && (
              <p className="local-meets-empty">No results found for this meet.</p>
            )}

            {resultsStatus === 'complete' && meetResults.length > 0 && (
              <LocalMeetResultsByWeightClass meetResults={meetResults} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default LocalMeets;
