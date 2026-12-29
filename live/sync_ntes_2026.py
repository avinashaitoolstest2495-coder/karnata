"""Enrich india_trains.json & india_stations.json with LIVE 2026 trains from NTES
and authentic respective-language native script station names across India."""
import json, pathlib, time
from concurrent.futures import ThreadPoolExecutor
from ntes import NTESClient

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAIL = ROOT / 'rail'

# Native respective-language station names (Kannada, Tamil, Telugu, Malayalam, Hindi, Marathi, Bengali, Gujarati, Odia, Punjabi)
NATIVE_NAMES = {
    # Karnataka (Kannada)
    'SBC': 'ಕೆಎಸ್‌ಆರ್ ಬೆಂಗಳೂರು', 'YPR': 'ಯಶವಂತಪುರ ಜಂ.', 'SMVB': 'ಸರ್ ಎಂ. ವಿಶ್ವೇಶ್ವರಯ್ಯ ಟರ್ಮಿನಲ್',
    'KJM': 'ಕೃಷ್ಣರಾಜಪುರಂ', 'BNC': 'ಬೆಂಗಳೂರು ಕಂಟೋನ್ಮೆಂಟ್', 'KGI': 'ಕೆಂಗೇರಿ', 'YNK': 'ಯಲಹಂಕ ಜಂ.',
    'WFD': 'ವೈಟ್‌ಫೀಲ್ಡ್', 'BAW': 'ಚಿಕ್ಕಬಾಣಾವರ', 'NMGA': 'ನೆಲಮಂಗಲ', 'KIGL': 'ಕುಣಿಗಲ್',
    'YY': 'ಯಡಿಯೂರು', 'BGNR': 'ಬಿ.ಜಿ. ನಗರ', 'SBGA': 'ಶ್ರವಣಬೆಳಗೊಳ', 'CNPA': 'ಚನ್ನರಾಯಪಟ್ಟಣ',
    'HAS': 'ಹಾಸನ', 'SKLR': 'ಸಕಲೇಶಪುರ', 'SBHR': 'ಸುಬ್ರಹ್ಮಣ್ಯ ರೋಡ್', 'KBPR': 'ಕಬಕ ಪುತ್ತೂರು',
    'BNTL': 'ಬಂಟ್ವಾಳ', 'MAJN': 'ಮಂಗಳೂರು ಜಂ.', 'MAQ': 'ಮಂಗಳೂರು ಸೆಂಟ್ರಲ್', 'SL': 'ಸುರತ್ಕಲ್',
    'UD': 'ಉಡುಪಿ', 'KUDA': 'ಕುಂದಾಪುರ', 'BYNR': 'ಬೈಂದೂರು', 'BTJL': 'ಭಟ್ಕಳ',
    'MRDW': 'ಮುರುಡೇಶ್ವರ', 'HNA': 'ಹೊನ್ನಾವರ', 'KT': 'ಕುಮಟಾ', 'GOK': 'ಗೋಕರ್ಣ ರೋಡ್',
    'ANKL': 'ಅಂಕೋಲಾ', 'KAWR': 'ಕಾರವಾರ', 'TK': 'ತುಮಕೂರು', 'TTR': 'ತಿಪಟೂರು',
    'DVG': 'ದಾವಣಗೆರೆ', 'HVR': 'ಹಾವೇರಿ', 'UBL': 'ಹುಬ್ಬಳ್ಳಿ ಜಂ.', 'DWR': 'ಧಾರವಾಡ',
    'MYS': 'ಮೈಸೂರು ಜಂ.', 'KRNR': 'ಕೆ.ಆರ್. ನಗರ', 'HLN': 'ಹೊಳೆನರಸೀಪುರ', 'ASK': 'ಅರಸೀಕೆರೆ ಜಂ.',
    'DRU': 'ಕಡೂರು', 'RRB': 'ಬೀರೂರು ಜಂ.', 'TKE': 'ತರೀಕೆರೆ', 'BDVT': 'ಭದ್ರಾವತಿ',
    'SMET': 'ಶಿವಮೊಗ್ಗ ಟೌನ್', 'KMSI': 'ಕುಂಸಿ', 'ARU': 'ಅರಸಾಳು', 'ANF': 'ಆನಂದಪುರ',
    'SRF': 'ಸಾಗರ ಜಂಬಗಾರು', 'TLGP': 'ತಾಳಗುಪ್ಪ', 'RMGM': 'ರಾಮನಗರ', 'CPT': 'ಚನ್ನಪಟ್ಟಣ',
    'MAD': 'ಮದ್ದೂರು', 'MYA': 'ಮಂಡ್ಯ', 'PANP': 'ಪಾಂಡವಪುರ', 'JRU': 'ಚಿಕ್ಕಜಾಜೂರು ಜಂ.',
    'HRR': 'ಹರಿಹರ', 'RNR': 'ರಾಣೆಬೆನ್ನೂರು', 'CTA': 'ಚಿತ್ರದುರ್ಗ', 'BGM': 'ಬೆಳಗಾವಿ',
    'LWR': 'ಲೋಂಡಾ ಜಂ.', 'GDG': 'ಗದಗ ಜಂ.', 'KBL': 'ಕೊಪ್ಪಳ', 'HPT': 'ಹೊಸಪೇಟೆ ಜಂ.',
    'TNGL': 'ತೋರಣಗಲ್ಲು', 'BAY': 'ಬಳ್ಳಾರಿ ಜಂ.', 'BJP': 'ವಿಜಯಪುರ', 'BGK': 'ಬಾಗಲಕೋಟೆ',
    'ALM': 'ಆಲಮಟ್ಟಿ', 'BDM': 'ಬಾದಾಮಿ', 'KLBG': 'ಕಲಬುರಗಿ ಜಂ.', 'WADI': 'ವಾಡಿ ಜಂ.',
    'YG': 'ಯಾದಗಿರಿ', 'RC': 'ರಾಯಚೂರು', 'BIDR': 'ಬೀದರ್', 'BWT': 'ಬಂಗಾರಪೇಟೆ ಜಂ.',
    'CMNR': 'ಚಾಮರಾಜನಗರ', 'NTW': 'ನಂಜನಗೂಡು ಟೌನ್', 'CMGR': 'ಚಿಕ್ಕಮಗಳೂರು',
    'SRPT': 'ಶ್ರೀರಂಗಪಟ್ಟಣ', 'S': 'ಶ್ರೀರಂಗಪಟ್ಟಣ', 'NHY': 'ನಾಗನಹಳ್ಳಿ',
    # Tamil Nadu (Tamil)
    'MAS': 'சென்னை சென்ட்ரல்', 'MS': 'சென்னை எழும்பூர்', 'TBM': 'தாம்பரம்',
    'CBE': 'கோயம்புத்தூர் ஜங்.', 'MDU': 'மதுரை ஜங்.', 'TPJ': 'திருச்சிராப்பள்ளி',
    'SA': 'சேலம் ஜங்.', 'KPD': 'காட்பாடி ஜங்.', 'JTJ': 'ஜோலார்பேட்டை',
    'RMM': 'ராமேஸ்வரம்', 'CAPE': 'கன்னியாகுமரி', 'TEN': 'திருநெൽവേലി',
    'ED': 'ஈரோடு ஜங்.', 'DG': 'திண்டுக்கல்', 'NCJ': 'நாகர்கோவில்',
    # Andhra Pradesh & Telangana (Telugu)
    'SC': 'సికింద్రాబాద్ జం.', 'HYB': 'హైదరాబాద్', 'KCG': 'కాచిగూడ',
    'BZA': 'విజయవాడ జం.', 'VSKP': 'విశాఖపట్నం', 'TPTY': 'తిరుపతి',
    'GTL': 'గుంతకల్లు జం.', 'GNT': 'గుంటూరు', 'WGL': 'వరంగల్', 'RJY': 'రాజమండ్రి',
    'NLR': 'నెల్లూరు', 'RU': 'రేణిగుంట', 'KMT': 'ఖమ్మం', 'KZJ': 'కాజీపేట',
    # Kerala (Malayalam)
    'TVC': 'തിരുവനന്തപുരം സെൻട്രൽ', 'ERS': 'എറണാകുളം ജം.', 'ERN': 'എറണാകുളം ടൗൺ',
    'CLT': 'കോഴിക്കോട്', 'CAN': 'കണ്ണൂർ', 'TCR': 'തൃശ്ശൂർ', 'KGQ': 'കാസർഗോഡ്',
    'QLN': 'കൊല്ലം', 'KTYM': 'കോട്ടയം', 'AWY': 'ആലുവ', 'PGT': 'പാലക്കാട് ജം.',
    # North India / Hindi belt (Devanagari Hindi)
    'NDLS': 'नई दिल्ली', 'DLI': 'पुरानी दिल्ली', 'NZM': 'हज़रत निज़ामुद्दीन',
    'ANVT': 'आनंद विहार टर्मिनल', 'BSB': 'वाराणसी जं.', 'AYC': 'अयोध्या कैंट',
    'LKO': 'लखनऊ', 'CNB': 'कानपुर सेंट्रल', 'PRYJ': 'प्रयागराज जं.',
    'JP': 'जयपुर जं.', 'JU': 'जोधपुर जं.', 'UDZ': 'उदयपुर सिटी', 'AII': 'अजमेर जं.',
    'PNBE': 'पटना जं.', 'GAYA': 'गया जं.', 'BPL': 'भोपाल जं.', 'RKMP': 'रानी कमलापति',
    'INDB': 'इंदौर जं.', 'JBP': 'जबलपुर', 'AGC': 'आगरा कैंट', 'GWL': 'ग्वालियर जं.',
    'VGLJ': 'वीरांगना लक्ष्मीबाई झांसी', 'JHS': 'झांसी जं.', 'HW': 'हरिद्वार',
    'DDN': 'देहरादून', 'JAT': 'जम्मू तवी', 'SVDK': 'श्री माता वैष्णो देवी कटरा',
    'CDG': 'चंडीगढ़', 'RNC': 'रांची', 'R': 'रायपुर जं.',
    # Maharashtra & Goa (Marathi / Konkani)
    'CSMT': 'मुंबई सीएसएमटी', 'CSTM': 'मुंबई सीएसएमटी', 'MMCT': 'मुंबई सेंट्रल',
    'BCT': 'मुंबई सेंट्रल', 'LTT': 'लोकमान्य तिलक टर्मिनस', 'BDTS': 'बांद्रा टर्मिनस',
    'DR': 'दादर', 'PUNE': 'पुणे जं.', 'NGP': 'नागपूर जं.', 'NK': 'नाशिक रोड',
    'SUR': 'सोलापूर', 'KOP': 'कोल्हापूर', 'MRJ': 'मिरज जं.', 'MAO': 'मडगाव जं.',
    'VSG': 'वास्को द गामा', 'THVM': 'थिवी', 'AWB': 'छत्रपती संभाजीनगर',
    # West Bengal (Bengali)
    'HWH': 'হাওড়া জং.', 'SDAH': 'শিয়ালদহ', 'KOAA': 'কলকাতা', 'NJP': 'নিউ জলপাইগুড়ি',
    # Gujarat (Gujarati)
    'ADI': 'અમદાવાદ જં.', 'ST': 'સુરત', 'BRC': 'વડોદરા જં.', 'RJT': 'રાજકોટ', 'GIMB': 'ગાંધીધામ',
    # Odisha (Odia)
    'BBS': 'ଭୁବନେଶ୍ୱର', 'PURI': 'ପୁରୀ', 'CTC': 'କଟକ',
    # Punjab (Punjabi)
    'ASR': 'ਅੰਮ੍ਰਿਤਸਰ ਜੰ.', 'LDH': 'ਲੁਧਿਆਣਾ', 'JUC': 'ਜਲੰਧਰ ਸਿਟੀ',
    # Assam (Assamese)
    'GHY': 'গুৱাহাটী', 'KYQ': 'কামাখ্যা',
}

# Queries to discover ALL modern 2026 trains missing from legacy DataMeet dataset
QUERIES = [
    'vande bharat', 'amrit bharat', 'shatabdi', 'rajdhani', 'duronto',
    'bengaluru', 'mysuru', 'mangaluru', 'hubballi', 'kalaburagi',
    'belagavi', 'shivamogga', 'karwar', 'dharwad', 'udupi', 'hosapete',
    'ballari', 'vijayapura', 'bidar', 'hassan', 'smvb',
    '20661', '20662', '20607', '20608', '20643', '20644', '20645', '20646',
    '20703', '20704', '20663', '20664', '20665', '20666', '22231', '22232',
    '22435', '22436', '20901', '20902', '20601', '20602', '20833', '20834',
    '16515', '16516', '16575', '16576', '16595', '16596', '16585', '16586',
    '12627', '12628', '16206', '16205', '12079', '12080', '12614', '12613',
]

def main():
    stations = json.loads((RAIL / 'india_stations.json').read_text(encoding='utf-8'))
    trains = json.loads((RAIL / 'india_trains.json').read_text(encoding='utf-8'))
    routes = json.loads((RAIL / 'india_routes.json').read_text(encoding='utf-8'))

    # Apply respective-language native names across all stations
    updated_st = 0
    st_map = {}
    for s in stations:
        if s[0] in NATIVE_NAMES:
            s[2] = NATIVE_NAMES[s[0]]
            updated_st += 1
        st_map[s[0]] = s
    print(f'Updated {updated_st} stations with native respective-language names!')

    # Keep index of existing trains
    train_idx = {t[0]: i for i, t in enumerate(trains)}
    client = NTESClient(timeout=10, retries=1)

    def run_query(q):
        try:
            res = client.search(q)
            return res.get('Trains') or [] if isinstance(res, dict) else []
        except Exception as e:
            return []

    added = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for items in pool.map(run_query, QUERIES):
            for it in items:
                num = str(it.get('TrainNumber') or '').strip()
                name = str(it.get('TrainName') or '').strip()
                fc = str(it.get('Source') or '').strip().upper()
                tc = str(it.get('Destination') or '').strip().upper()
                ttype = str(it.get('Type') or 'EXP').strip()
                if not num or not name:
                    continue
                if ttype == 'VNDB':
                    ttype = 'VB'
                if num in train_idx:
                    # Update name/type to latest 2026 official NTES naming if Vande Bharat / modern
                    t = trains[train_idx[num]]
                    if ttype == 'VB' or 'VANDE' in name.upper() or 'AMRIT' in name.upper():
                        t[1] = name.title() if name.isupper() else name
                        t[9] = ttype
                else:
                    # Insert new 2026 train!
                    new_t = [num, name.title() if name.isupper() else name, fc, tc, '--:--', '--:--', 0, 6, 0, ttype, 'IR', '']
                    train_idx[num] = len(trains)
                    trains.append(new_t)
                    added += 1
                    # Build straight-line fallback route if both stations exist so it immediately appears on map!
                    if num not in routes and fc in st_map and tc in st_map:
                        fs, ts = st_map[fc], st_map[tc]
                        routes[num] = [[round(fs[3], 3), round(fs[4], 3)], [round(ts[3], 3), round(ts[4], 3)]]

    # Also ensure SMVB station exists
    if 'SMVB' not in st_map:
        stations.insert(0, ['SMVB', 'SMVT Bengaluru', 'ಸರ್ ಎಂ. ವಿಶ್ವೇಶ್ವರಯ್ಯ ಟರ್ಮಿನಲ್', 12.9968, 77.6512, 'Karnataka', 'SWR'])
        st_map['SMVB'] = stations[0]

    trains.sort(key=lambda t: t[0])
    (RAIL / 'india_stations.json').write_text(json.dumps(stations, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (RAIL / 'india_trains.json').write_text(json.dumps(trains, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (RAIL / 'india_routes.json').write_text(json.dumps(routes, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Added {added} BRAND NEW 2026 NTES trains! Total trains now: {len(trains)} | Total routes: {len(routes)}')

if __name__ == '__main__':
    main()
