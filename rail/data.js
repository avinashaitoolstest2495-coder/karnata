const stationNames = Object.fromEntries(`YPR|Yesvantpur Jn|ಯಶವಂತಪುರ
BAW|Chikkabanavara|ಚಿಕ್ಕಬಾಣಾವರ
NMGA|Nelamangala|ನೆಲಮಂಗಲ
KIGL|Kunigal|ಕುಣಿಗಲ್
YY|Yediyur|ಯಡಿಯೂರು
BGNR|B.G. Nagar|ಬಿ.ಜಿ. ನಗರ
SBGA|Shravanabelagola|ಶ್ರವಣಬೆಳಗೊಳ
CNPA|Channarayapatna|ಚನ್ನರಾಯಪಟ್ಟಣ
HAS|Hassan|ಹಾಸನ
SKLR|Sakleshpur|ಸಕಲೇಶಪುರ
SBHR|Subrahmanya Rd|ಸುಬ್ರಹ್ಮಣ್ಯ ರೋಡ್
KBPR|Kabaka Puttur|ಕಬಕ ಪುತ್ತೂರು
BNTL|Bantawal|ಬಂಟ್ವಾಳ
MAJN|Mangaluru Jn|ಮಂಗಳೂರು ಜಂ.
SL|Surathkal|ಸುರತ್ಕಲ್
UD|Udupi|ಉಡುಪಿ
KUDA|Kundapura|ಕುಂದಾಪುರ
BYNR|Byndoor|ಬೈಂದೂರು
BTJL|Bhatkal|ಭಟ್ಕಳ
MRDW|Murdeshwar|ಮುರುಡೇಶ್ವರ
HNA|Honnavar|ಹೊನ್ನಾವರ
KT|Kumta|ಕುಮಟಾ
GOK|Gokarna Road|ಗೋಕರ್ಣ ರೋಡ್
ANKL|Ankola|ಅಂಕೋಲಾ
KAWR|Karwar|ಕಾರವಾರ
SBC|KSR Bengaluru|ಕೆಎಸ್‌ಆರ್ ಬೆಂಗಳೂರು
TK|Tumakuru|ತುಮಕೂರು
DVG|Davanagere|ದಾವಣಗೆರೆ
HVR|Haveri|ಹಾವೇರಿ
UBL|Hubballi Jn|ಹುಬ್ಬಳ್ಳಿ ಜಂ.
DWR|Dharwad|ಧಾರವಾಡ
MYS|Mysuru Jn|ಮೈಸೂರು ಜಂ.
KRNR|K.R. Nagar|ಕೆ.ಆರ್. ನಗರ
HLN|Holenarasipura|ಹೊಳೆನರಸೀಪುರ
ASK|Arsikere Jn|ಅರಸೀಕೆರೆ ಜಂ.
DRU|Kadur|ಕಡೂರು
RRB|Birur Jn|ಬೀರೂರು ಜಂ.
TKE|Tarikere|ತರೀಕೆರೆ
BDVT|Bhadravati|ಭದ್ರಾವತಿ
SMET|Shivamogga Town|ಶಿವಮೊಗ್ಗ ಟೌನ್
KMSI|Kumsi|ಕುಂಸಿ
ARU|Arasalu|ಅರಸಾಳು
ANF|Anandapuram|ಆನಂದಪುರ
SRF|Sagar Jambagaru|ಸಾಗರ ಜಂಬಗಾರು
TLGP|Talguppa|ತಾಳಗುಪ್ಪ
KGI|Kengeri|ಕೆಂಗೇರಿ
RMGM|Ramanagara|ರಾಮನಗರ
MYA|Mandya|ಮಂಡ್ಯ
TTR|Tiptur|ತಿಪಟೂರು
JRU|Chikjajur Jn|ಚಿಕ್ಕಜಾಜೂರು ಜಂ.
HRR|Harihar|ಹರಿಹರ
RNR|Ranebennur|ರಾಣೆಬೆನ್ನೂರು`.split('\n').map(x=>{let [k,...v]=x.split('|');return [k,v]}));
const ghat='YPR0700 BAW0710+1 NMGA0721+1 KIGL0755+1 YY0814+1 BGNR0828+1 SBGA0858+1 CNPA0908+1 HAS1005+10 SKLR1105+15 SBHR1420+5 KBPR1508+2 BNTL1538+2 ';
const trains=[
[16575,'Gomteshwara Express','ಗೊಮ್ಮಟೇಶ್ವರ ಎಕ್ಸ್‌ಪ್ರೆಸ್',358,'247',ghat+'MAJN1640'],
[20661,'Dharwad Vande Bharat','ಧಾರವಾಡ ವಂದೇ ಭಾರತ್',490,'134567','SBC0545 YPR0555+2 TK0636+2 DVG0930+2 HVR1020+2 UBL1115+5 DWR1200'],
[16515,'Karwar Express','ಕಾರವಾರ ಎಕ್ಸ್‌ಪ್ರೆಸ್',614,'135',ghat+'MAJN1635+10 SL1730+2 UD1800+2 KUDA1830+2 BYNR1904+2 BTJL1928+2 MRDW2000+2 HNA2024+2 KT2040+2 GOK2102+2 ANKL2122+2 KAWR2310'],
[12614,'Wodeyar Express','ಒಡೆಯರ್ ಎಕ್ಸ್‌ಪ್ರೆಸ್',138,'1234567','SBC1515 KGI1534+1 RMGM1601+1 MYA1634+1 MYS1745'],
[16206,'Talguppa Express','ತಾಳಗುಪ್ಪ ಎಕ್ಸ್‌ಪ್ರೆಸ್',372,'1234567','MYS0600 KRNR0634+1 HLN0723+2 HAS0758+2 ASK0853+2 DRU0926+2 RRB0938+2 TKE1007+1 BDVT1028+2 SMET1100+5 KMSI1125+1 ARU1140+1 ANF1203+2 SRF1233+2 TLGP1325'],
[12079,'Jan Shatabdi Express','ಜನಶತಾಬ್ದಿ ಎಕ್ಸ್‌ಪ್ರೆಸ್',469,'1234567','SBC0600 YPR0610+2 TK0658+2 TTR0749+1 ASK0812+3 RRB0849+1 JRU0934+1 DVG1010+2 HRR1026+1 RNR1047+1 HVR1114+1 UBL1250']
].map(([id,en,kn,km,days,raw])=>{
 let stops=raw.split(' ').map(v=>{let [,code,h,m,d]=v.match(/^([A-Z]+)(\d\d)(\d\d)(?:\+(\d+))?$/),a=60*h+Number(m);return {code,a,b:a+(+d||0)}})
 return {id,name:[en,kn],km,days,stops,start:stops[0].a,end:stops.at(-1).a}
});
const places=[
 [77.59,12.97,'Bengaluru','ಬೆಂಗಳೂರು'],[76.65,12.31,'Mysuru','ಮೈಸೂರು'],[74.86,12.87,'Mangaluru','ಮಂಗಳೂರು'],[75.77,13.32,'Chikkamagaluru','ಚಿಕ್ಕಮಗಳೂರು'],[75.73,12.42,'Madikeri','ಮಡಿಕೇರಿ'],[75.57,13.93,'Shivamogga','ಶಿವಮೊಗ್ಗ'],[74.74,13.34,'Udupi','ಉಡುಪಿ'],[77.1,13.34,'Tumakuru','ತುಮಕೂರು'],[76.12,13,'Hassan','ಹಾಸನ'],[76.9,12.52,'Mandya','ಮಂಡ್ಯ'],[75.15,15.35,'Hubballi','ಹುಬ್ಬಳ್ಳಿ'],[75.92,14.46,'Davanagere','ದಾವಣಗೆರೆ'],[76.4,14.22,'Chitradurga','ಚಿತ್ರದುರ್ಗ'],[76.25,13.31,'Arsikere','ಅರಸೀಕೆರೆ'],[75.4,14.8,'Haveri','ಹಾವೇರಿ'],[75.01,15.44,'Dharwad','ಧಾರವಾಡ'],[74.5,15.85,'Belagavi','ಬೆಳಗಾವಿ'],[76.46,15.34,'Hosapete','ಹೊಸಪೇಟೆ'],[76.92,15.14,'Ballari','ಬಳ್ಳಾರಿ'],[74.14,14.81,'Karwar','ಕಾರವಾರ'],
 [76.48,13.26,'Tiptur','ತಿಪಟೂರು'],[75.99,13.16,'Belur','ಬೇಲೂರು'],[75.25,13.42,'Sringeri','ಶೃಂಗೇರಿ'],[75.28,12.95,'Dharmasthala','ಧರ್ಮಸ್ಥಳ'],[75.46,13.14,'Kalasa','ಕಳಸ'],[75.59,13.05,'Mudigere','ಮೂಡಿಗೆರೆ'],[75.38,12.56,'Sullia','ಸುಳ್ಯ'],[75.6,12.66,'Kukke','ಕುಕ್ಕೆ'],[75.85,12.6,'Somwarpet','ಸೋಮವಾರಪೇಟೆ'],[76.07,12.46,'Kushalnagar','ಕುಶಾಲನಗರ'],[75.8,12.19,'Virajpet','ವಿರಾಜಪೇಟೆ'],[75,12.5,'Kasaragod','ಕಾಸರಗೋಡು'],[75.37,11.87,'Kannur','ಕಣ್ಣೂರು'],[76.65,12.12,'Nanjangud','ನಂಜನಗೂಡು'],[76.29,12.3,'Hunsur','ಹುಣಸೂರು'],[76.25,12.78,'Holenarasipura','ಹೊಳೆನರಸೀಪುರ'],[77.28,12.72,'Ramanagara','ರಾಮನಗರ'],[77.42,12.55,'Kanakapura','ಕನಕಪುರ'],[77.69,13.24,'Devanahalli','ದೇವನಹಳ್ಳಿ'],[77.73,13.43,'Chikkaballapur','ಚಿಕ್ಕಬಳ್ಳಾಪುರ'],[76.9,13.75,'Sira','ಶಿರಾ'],[75.03,14.17,'Sagara','ಸಾಗರ'],[74.7,13.63,'Kundapura','ಕುಂದಾಪುರ'],[74.84,14.62,'Sirsi','ಶಿರಸಿ'],[74.48,14.09,'Murdeshwar','ಮುರುಡೇಶ್ವರ'],[75.63,14.6,'Ranebennur','ರಾಣೆಬೆನ್ನೂರು'],[76.7,11.41,'Ooty','ಊಟಿ'],[76.04,11.61,'Kalpetta','ಕಲ್ಪೆಟ್ಟ'],[76.94,11.92,'Chamarajanagar','ಚಾಮರಾಜನಗರ'],[76.02,13.55,'Kadur','ಕಡೂರು'],[75.02,13.21,'Karkala','ಕಾರ್ಕಳ'],[77.83,12.74,'Hosur','ಹೊಸೂರು'],[78.13,13.13,'Kolar','ಕೋಲಾರ'],[76.1,15.42,'Koppal','ಕೊಪ್ಪಳ'],[75.63,15.43,'Gadag','ಗದಗ'],[74.62,15.25,'Dandeli','ದಾಂಡೇಲಿ'],[75.04,16.18,'Gokak','ಗೋಕಾಕ'],[75.7,16.17,'Bagalkot','ಬಾಗಲಕೋಟೆ'],[76.99,13.51,'Madhugiri','ಮಧುಗಿರಿ']
];

// Architectural & scenic metadata for all 52 stations (tier: 3=major terminal/junction, 2=town/scenic, 1=halt/rural)
// style: 'palace' | 'metro' | 'junction' | 'ghat' | 'coastal' | 'heritage' | 'town'
const stationMeta = {
 SBC:{tier:3,style:'palace',tag:['Grand Terminal · Heritage Domes','ಪ್ರಧಾನ ನಿಲ್ದಾಣ · ಪಾರಂಪರಿಕ ಗುಮ್ಮಟಗಳು']},
 YPR:{tier:3,style:'metro',tag:['Modern Junction · Skybridge','ಆಧುನಿಕ ಜಂಕ್ಷನ್ · ಸ್ಕೈಬ್ರಿಡ್ಜ್']},
 MYS:{tier:3,style:'palace',tag:['Royal Heritage Terminal','ಮೈಸೂರು ಪಾರಂಪರಿಕ ನಿಲ್ದಾಣ']},
 UBL:{tier:3,style:'junction',tag:['SWR HQ · Grand Canopy','ಹುಬ್ಬಳ್ಳಿ ಜಂಕ್ಷನ್ · ನೈಋತ್ಯ ರೈಲ್ವೆ']},
 MAJN:{tier:3,style:'coastal',tag:['Coastal Junction · Palms','ಕರಾವಳಿ ಜಂಕ್ಷನ್ · ತೆಂಗಿನ ತೋಟ']},
 DWR:{tier:2,style:'junction',tag:['Twin-City Terminus','ಧಾರವಾಡ ನಿಲ್ದಾಣ']},
 HAS:{tier:3,style:'junction',tag:['Malnad Gateway Junction','ಮಲೆನಾಡು ದ್ವಾರ ಜಂಕ್ಷನ್']},
 ASK:{tier:3,style:'junction',tag:['Key Rail Crossroads','ಪ್ರಮುಖ ರೈಲು ಜಂಕ್ಷನ್']},
 DVG:{tier:2,style:'metro',tag:['Central Karnataka Hub','ಮಧ್ಯ ಕರ್ನಾಟಕ ಕೇಂದ್ರ']},
 SMET:{tier:2,style:'ghat',tag:['Malnad Town Terminus','ಮಲೆನಾಡು ನಗರ ನಿಲ್ದಾಣ']},
 SKLR:{tier:2,style:'ghat',tag:['Western Ghats Summit','ಪಶ್ಚಿಮ ಘಟ್ಟದ ಹೆಬ್ಬಾಗಿಲು']},
 SBHR:{tier:2,style:'ghat',tag:['Ghat Valley Station','ಘಟ್ಟದ ಕಣಿವೆ ನಿಲ್ದಾಣ']},
 SBGA:{tier:2,style:'heritage',tag:['Vindhyagiri Monolith View','ಶ್ರವಣಬೆಳಗೊಳ ಬೆಟ್ಟದ ನೋಟ']},
 TLGP:{tier:2,style:'ghat',tag:['Jog Falls Gateway','ಜೋಗ ಜಲಪಾತದ ಹೆಬ್ಬಾಗಿಲು']},
 UD:{tier:2,style:'coastal',tag:['Temple Town · Coastal','ಉಡುಪಿ ಕರಾವಳಿ ನಿಲ್ದಾಣ']},
 MRDW:{tier:2,style:'coastal',tag:['Seaside Shrine Station','ಸಮುದ್ರ ತೀರದ ನಿಲ್ದಾಣ']},
 GOK:{tier:2,style:'coastal',tag:['Coastal Heritage Stop','ಗೋಕರ್ಣ ಕರಾವಳಿ ನಿಲ್ದಾಣ']},
 KAWR:{tier:2,style:'coastal',tag:['Arabian Sea Terminus','ಅರಬ್ಬಿ ಸಮುದ್ರ ತೀರ']},
 SL:{tier:2,style:'coastal',tag:['Surathkal Coast','ಸುರತ್ಕಲ್ ಕರಾವಳಿ']},
 KUDA:{tier:2,style:'coastal',tag:['Kundapura River Town','ಕುಂದಾಪುರ ನಿಲ್ದಾಣ']},
 BYNR:{tier:1,style:'coastal',tag:['Coastal Foothills','ಬೈಂದೂರು ನಿಲ್ದಾಣ']},
 BTJL:{tier:2,style:'coastal',tag:['Coastal Trading Port','ಭಟ್ಕಳ ಕರಾವಳಿ']},
 HNA:{tier:2,style:'coastal',tag:['Sharavathi Estuary','ಶರಾವತಿ ನದಿ ತೀರ']},
 KT:{tier:1,style:'coastal',tag:['Konkan Coast Town','ಕುಮಟಾ ನಿಲ್ದಾಣ']},
 ANKL:{tier:1,style:'coastal',tag:['Coastal Crossing','ಅಂಕೋಲಾ ನಿಲ್ದಾಣ']},
 KBPR:{tier:1,style:'ghat',tag:['Ghat Foothill Station','ಕಬಕ ಪುತ್ತೂರು']},
 BNTL:{tier:1,style:'coastal',tag:['Netravati Valley','ನೇತ್ರಾವತಿ ಕಣಿವೆ']},
 TK:{tier:2,style:'town',tag:['Smart City Junction','ತುಮಕೂರು ನಿಲ್ದಾಣ']},
 HVR:{tier:2,style:'town',tag:['Cardamom Town','ಹಾವೇರಿ ನಿಲ್ದಾಣ']},
 RRB:{tier:2,style:'junction',tag:['Historic Junction','ಬೀರೂರು ಜಂಕ್ಷನ್']},
 JRU:{tier:2,style:'junction',tag:['Hill Junction','ಚಿಕ್ಕಜಾಜೂರು ಜಂಕ್ಷನ್']},
 HRR:{tier:1,style:'town',tag:['Tungabhadra Bank','ತುಂಗಭದ್ರಾ ತೀರ']},
 RNR:{tier:1,style:'town',tag:['Plains Market Town','ರಾಣೆಬೆನ್ನೂರು']},
 TTR:{tier:1,style:'town',tag:['Coconut Belt Stop','ತಿಪಟೂರು ನಿಲ್ದಾಣ']},
 KGI:{tier:2,style:'metro',tag:['West Bengaluru Hub','ಕೆಂಗೇರಿ ನಿಲ್ದಾಣ']},
 RMGM:{tier:2,style:'heritage',tag:['Silk City · Rocky Hills','ರಾಮನಗರ ಬೆಟ್ಟಗಳು']},
 MYA:{tier:2,style:'town',tag:['Sugar City Stop','ಮಂಡ್ಯ ನಿಲ್ದಾಣ']},
 BAW:{tier:1,style:'metro',tag:['Bengaluru Suburb','ಚಿಕ್ಕಬಾಣಾವರ']},
 NMGA:{tier:1,style:'town',tag:['Town Crossing','ನೆಲಮಂಗಲ']},
 KIGL:{tier:1,style:'town',tag:['Lakeside Town','ಕುಣಿಗಲ್']},
 YY:{tier:1,style:'heritage',tag:['Heritage Crossing','ಯಡಿಯೂರು']},
 BGNR:{tier:1,style:'town',tag:['Campus Town Stop','ಬಿ.ಜಿ. ನಗರ']},
 CNPA:{tier:1,style:'town',tag:['Town Station','ಚನ್ನರಾಯಪಟ್ಟಣ']},
 KRNR:{tier:1,style:'town',tag:['Cauvery Plain Stop','ಕೆ.ಆರ್. ನಗರ']},
 HLN:{tier:1,style:'town',tag:['Hemavathi Valley','ಹೊಳೆನರಸೀಪುರ']},
 DRU:{tier:1,style:'town',tag:['Gateway to Chikkamagaluru','ಕಡೂರು ನಿಲ್ದಾಣ']},
 TKE:{tier:1,style:'ghat',tag:['Areca Belt Stop','ತರೀಕೆರೆ']},
 BDVT:{tier:2,style:'town',tag:['Industrial Heritage Town','ಭದ್ರಾವತಿ']},
 KMSI:{tier:1,style:'ghat',tag:['Forest Edge Stop','ಕುಂಸಿ ನಿಲ್ದಾಣ']},
 ARU:{tier:1,style:'ghat',tag:['Malgudi Country Stop','ಅರಸಾಳು ನಿಲ್ದಾಣ']},
 ANF:{tier:1,style:'ghat',tag:['Malnad Forest Stop','ಆನಂದಪುರ']},
 SRF:{tier:2,style:'ghat',tag:['Sagara Malnad Hub','ಸಾಗರ ಜಂಬಗಾರು']}
};
