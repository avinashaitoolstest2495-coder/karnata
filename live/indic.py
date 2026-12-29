"""Station names in the language of the state they stand in."""
import re
LANG = {'Karnataka': 'kn', 'Tamil Nadu': 'ta', 'Puducherry': 'ta', 'Andhra Pradesh': 'te', 'Telangana': 'te', 'Kerala': 'ml', 'Maharashtra': 'mr', 'Goa': 'mr',
        'Gujarat': 'gu', 'Dadra and Nagar Haveli and Daman and Diu': 'gu', 'West Bengal': 'bn', 'Tripura': 'bn', 'Odisha': 'or', 'Punjab': 'pa', 'Assam': 'as',
        'Sikkim': 'hi', 'Arunachal Pradesh': 'en', 'Meghalaya': 'en', 'Mizoram': 'en', 'Nagaland': 'en', 'Manipur': 'en', 'Lakshadweep': 'ml', 'Andaman and Nicobar': 'hi'}
BLOCK = {'bn': 0x980, 'as': 0x980, 'pa': 0xA00, 'gu': 0xA80, 'or': 0xB00, 'ta': 0xB80, 'te': 0xC00, 'kn': 0xC80, 'ml': 0xD00}
JN = {'kn': 'ಜಂಕ್ಷನ್', 'ta': 'சந்திப்பு', 'te': 'జంక్షన్', 'ml': 'ജങ്ഷൻ', 'mr': 'जंक्शन', 'hi': 'जंक्शन', 'gu': 'જંક્શન', 'bn': 'জংশন', 'as': 'জংচন', 'or': 'ଜଙ୍କସନ', 'pa': 'ਜੰਕਸ਼ਨ'}
CONS = '[\u0915-\u0939]'
TAM = str.maketrans('खगघछझठडढथदधफबभशृ', 'कककचजटटटतततपपपषि')


def right_script(s, lang):
    base = 0x900 if lang in ('hi', 'mr') else BLOCK.get(lang)
    return bool(base and any(base <= ord(c) < base + 0x80 for c in s or ''))


def from_hindi(hi, lang):
    """The scripts of India share one layout, so letters map one to one; only endings differ."""
    if not hi or lang not in BLOCK:
        return ''
    hi = re.sub(r'[\u200c\u200d;]', '', hi).strip()
    hi = hi.translate(str.maketrans({'\u0958': 'क', '\u0959': 'ख', '\u095a': 'ग', '\u095b': 'ज', '\u095c': 'ड', '\u095d': 'ढ', '\u095e': 'फ', '\u095f': 'य', '\u093c': None, '\u0901': '\u0902', '\u0949': '\u093e', '\u0945': '\u0947', '\u0911': 'आ', '\u090d': 'ए', '\u0931': 'र', '\u0929': 'न', '\u0934': 'ळ'}))
    junction = bool(re.search(r'\s*(जं\.?|जंक्शन|जंकशन|ज\.)\s*$', hi))
    hi = re.sub(r'\s*(जं\.?|जंक्शन|जंकशन|ज\.)\s*$', '', hi)
    if lang in ('kn', 'te', 'ml', 'ta'):                       # southern scripts write the silent ending out
        hi = re.sub(f'({CONS})(?=$|[\\s().-])', lambda m: ('\u0902' if m[1] == 'म' else m[1] + '\u094d'), hi) if lang != 'ta' else re.sub(f'({CONS})(?=$|[\\s().-])', '\\1\u094d', hi)
        hi = hi.replace('\u0947', '\u0947').replace('\u094b', '\u094b')
    if lang == 'ta':
        hi = hi.translate(TAM)
        hi = re.sub('\u0902(?=[क])', 'ङ\u094d', hi); hi = re.sub('\u0902(?=[चज])', 'ञ\u094d', hi); hi = re.sub('\u0902(?=[ट])', 'ण\u094d', hi)
        hi = re.sub('\u0902(?=[त])', 'न\u094d', hi); hi = hi.replace('\u0902', 'म\u094d').replace('\u0903', '')
    if lang in ('bn', 'as', 'or'):
        hi = hi.replace('व', 'ब')
    if lang == 'pa':
        hi = hi.replace('\u0943', '\u094dरि').replace('ऋ', 'रि').replace('ष', 'श').replace('ळ', 'ल')
    if lang == 'bn' or lang == 'as':
        hi = hi.replace('ळ', 'ल')
    off = BLOCK[lang] - 0x900
    out = ''.join(chr(ord(c) + off) if 0x900 <= ord(c) < 0x964 else c for c in hi)
    if lang == 'as':
        out = out.replace('\u09b0', '\u09f0')
    if lang == 'pa':
        out = out.replace('\u0a36', '\u0a38\u0a3c').replace('\u0a33', '\u0a32\u0a3c')
    return (out + (' ' + JN[lang] if junction else '')).strip()
