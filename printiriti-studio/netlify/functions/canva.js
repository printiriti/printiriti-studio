const https = require('https');

// Canva API configuration
const CANVA_API_BASE = 'api.canva.com';

function makeCanvaRequest(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: CANVA_API_BASE,
      path: `/rest/v1${path}`,
      method: method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch(e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// Slot map for Parejas/Amor album (DAHKmPhn1ks)
const SLOT_MAP = {
  parejas: {
    album: {
      'PORT': { page: 0, elementId: 'PB05pqB8bllbR3rN-LBTPY4fMQyMWb8g8' },
      'H01':  { page: 2, elementId: 'PB4WsZ5ttZrlP1xn-LBKZBSC08DQKw1CK' },
      'H02':  { page: 3, elementId: 'PBMzvyGwPs28CJCz-LBrvTlKMl9l4Q1j5' },
      'H03':  { page: 4, elementId: 'PBsFTRSYkY9PYSNX-LB2CPRFF314NvBpZ' },
      'H04':  { page: 4, elementId: 'PBsFTRSYkY9PYSNX-LBkm8YXTmK1G2t7M' },
      'H05':  { page: 5, elementId: 'PB3gWsSbpz5mYb1C-LBt2vs4tTWVyFM49' },
      'H06':  { page: 6, elementId: 'PBXzRPypRBJvYSr4-LB3WbhPdb17ZPb8t' },
      'H07':  { page: 6, elementId: 'PBXzRPypRBJvYSr4-LBcd9pM7184b1sG7' },
      'H08':  { page: 7, elementId: 'PBpTbhSt56JzRVCB-LBKSt1Dcbt95VPzT' },
      'H09':  { page: 7, elementId: 'PBpTbhSt56JzRVCB-LBgHp4qcHHCw28tm' },
      'H10':  { page: 9, elementId: 'PB9vLHN4RHRDbb0m-LBL1njqSs75FKBCt' },
      'H11':  { page: 9, elementId: 'PB9vLHN4RHRDbb0m-LBdTxt8CyTMpDTL8' },
      'H12':  { page: 10, elementId: 'PBfLn84JG12pBLV5-LBhpqx48Qqsnb6vd' },
      'H13':  { page: 10, elementId: 'PBfLn84JG12pBLV5-LB2Fq9yjTdGBdRqP' },
      'H14':  { page: 11, elementId: 'PBBSkMvK0VDCF5JD-LBpzpHhSnNnkhlBM' },
      'H15':  { page: 12, elementId: 'PBQCY8Jr2r0HfF5S-LBBSBl20kdRh4tX6' },
      'CONT': { page: 15, elementId: 'PBLvcd6bKCrGxvGc-LBnbmkk1W1qpwHWv' },
    }
  }
};

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const { action, token, designId, assetId, elementId, pageIndex, driveFileId, driveApiKey, tematica, fotos } = JSON.parse(event.body);

    // Action: upload_and_insert - upload a Drive file to Canva and insert into design
    if (action === 'upload_asset') {
      // Download from Drive and upload to Canva
      const driveUrl = `https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media&key=${driveApiKey}`;
      
      // Upload to Canva assets
      const uploadRes = await makeCanvaRequest('POST', '/assets/upload', {
        name: driveFileId,
        url: driveUrl
      }, token);
      
      return { statusCode: 200, headers, body: JSON.stringify(uploadRes.body) };
    }

    // Action: insert_photo - insert an asset into a specific slot in the design
    if (action === 'insert_photo') {
      const res = await makeCanvaRequest('POST', `/designs/${designId}/pages/${pageIndex}/elements/${elementId}/replace`, {
        asset_id: assetId
      }, token);
      
      return { statusCode: 200, headers, body: JSON.stringify(res.body) };
    }

    // Action: get_slot_map - return the slot map for a theme
    if (action === 'get_slot_map') {
      const map = SLOT_MAP[tematica] || null;
      return { statusCode: 200, headers, body: JSON.stringify({ map }) };
    }

    // Action: process_album - full flow: upload all photos and insert them
    if (action === 'process_album') {
      const slotMap = SLOT_MAP[tematica]?.album;
      if (!slotMap) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: 'Tematica no encontrada: ' + tematica }) };
      }

      const results = [];
      
      for (const foto of fotos) {
        const slot = slotMap[foto.prefix]; // e.g. 'H01', 'PORT', 'CONT'
        if (!slot) {
          results.push({ foto: foto.prefix, status: 'skipped', reason: 'no slot mapping' });
          continue;
        }

        try {
          // 1. Upload asset to Canva
          const driveUrl = `https://www.googleapis.com/drive/v3/files/${foto.driveId}?alt=media&key=${driveApiKey}`;
          const uploadRes = await makeCanvaRequest('POST', '/assets/upload', {
            name: foto.nw,
            url: driveUrl
          }, token);

          if (!uploadRes.body?.job?.id) {
            results.push({ foto: foto.prefix, status: 'error', reason: 'upload failed', detail: uploadRes.body });
            continue;
          }

          const assetJobId = uploadRes.body.job.id;
          
          // 2. Wait for asset to be ready (poll)
          let assetId = null;
          for (let i = 0; i < 10; i++) {
            await new Promise(r => setTimeout(r, 1000));
            const jobRes = await makeCanvaRequest('GET', `/assets/upload/${assetJobId}`, null, token);
            if (jobRes.body?.job?.status === 'success') {
              assetId = jobRes.body.job.asset?.id;
              break;
            }
          }

          if (!assetId) {
            results.push({ foto: foto.prefix, status: 'error', reason: 'asset not ready' });
            continue;
          }

          // 3. Insert into design slot
          const insertRes = await makeCanvaRequest('POST', `/designs/${designId}/pages/${slot.page}/elements/${slot.elementId}/replace`, {
            asset_id: assetId
          }, token);

          results.push({ 
            foto: foto.prefix, 
            status: insertRes.status === 200 ? 'ok' : 'error',
            detail: insertRes.body 
          });

        } catch(e) {
          results.push({ foto: foto.prefix, status: 'error', reason: e.message });
        }
      }

      return { statusCode: 200, headers, body: JSON.stringify({ results }) };
    }

    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Unknown action' }) };

  } catch(e) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: e.message }) };
  }
};
