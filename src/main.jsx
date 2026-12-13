// Demo build (2026-11-18): first – the components' module-level t() calls (status maps, filter options,
// table columns, form schemas) run on import and need the language already set
import './i18n';
import React from 'react';
import ReactDOM from 'react-dom/client';
import {Provider} from 'react-redux';
import App from './App';
import {BrowserRouter} from "react-router-dom"

import {store} from './store/store';
import {isStorageAvailable, showStorageNotice} from './mocks/shared/storageCheck';
import {startVersionCheck} from './utils/versionCheck';
import {startPhotoSkeletons} from './utils/photoSkeleton';

// Demo build: a tab running an outdated bundle reloads to the deployed one (src/utils/versionCheck.js)
startVersionCheck();

// Photo skeletons stop shimmering once their photo has loaded (src/utils/photoSkeleton.js)
startPhotoSkeletons();

// Demo build: with site data blocked the demo can't keep its data (or run its mock worker) – show a notice
// instead of a white screen (src/mocks/shared/storageCheck.ts)
if (!isStorageAvailable()) {
    showStorageNotice(document.getElementById('root'));
} else {
    // Demo mode: the mock backend must be running before the app's first request (session check in App.jsx)
    // loaded only here: MSW itself reads localStorage as soon as it is imported
    import('./mocks/browser')
        .then(({startMockBackend}) => startMockBackend())
        .catch((error) => console.error('Mock backend failed to start:', error))
        .then(() => {
            const root = ReactDOM.createRoot(document.getElementById('root'));
            root.render(
                <BrowserRouter basename={import.meta.env.BASE_URL}>
                    <Provider store={store}>
                        <App/>
                    </Provider>
                </BrowserRouter>
            );
        });
}

