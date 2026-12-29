from update import summarize,IST,dt
now=dt.datetime(2026,12,28,20,34,tzinfo=IST)
sample={'TN':'16515','STD':'28-Dec-2026','LTIME':'28-Dec-2026 20:30','LSTN':'CTTP','LDEL':6,
 'STNS':[{'SC':'BTJL','DIST':505,'WTTSTNS':[{'SC':'CTTP','DIST':511}]},{'SC':'MRDW','DIST':519}]}
def check(r):return summarize(r,'16515','28-Dec-2026',now)
assert check(sample)['km']==511
for delta in [{'STD':'27-Dec-2026'},{'TN':'16575'},{'LTIME':'28-Dec-2026 21:00'},{'LSTN':None}]:
    try:check(dict(sample,**delta))
    except ValueError:continue
    raise AssertionError(delta)
print('Service date, timestamp, train number and location checks passed')
