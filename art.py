import math
s=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 320" fill="none"><defs><pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" stroke="#a6d2ee" stroke-opacity=".12"/></pattern></defs><rect width="520" height="320" fill="url(#grid)"/>']
def P(x,y,z):return (252+(x-y)*1.28,230+(x+y)*.56-z)
def pts(a):return ' '.join('%.2f,%.2f'%P(*p) for p in a)
def poly(a,c):s.append(f'<polygon points="{pts(a)}" fill="{c}" stroke="#def5ff" stroke-width="1.1"/>')
def line(a,c='#b6e3f1',w=.7):s.append(f'<polyline points="{pts(a)}" stroke="{c}" stroke-width="{w}"/>')
for i in range(-90,105,12):
 line([(i,-105,0),(i,110,0)],'#5a96bd',.4);line([(-110,i,0),(110,i,0)],'#5a96bd',.4)
def box(x,y,w,d,z,h,win=True):
 X=x+w;Y=y+d;H=z+h
 poly([(x,Y,z),(X,Y,z),(X,Y,H),(x,Y,H)],'#295b89')
 poly([(X,y,z),(X,Y,z),(X,Y,H),(X,y,H)],'#1e4975')
 poly([(x,y,H),(X,y,H),(X,Y,H),(x,Y,H)],'#467ca2')
 if win:
  for k in range(z+5,H-1,9):
   line([(x,Y,k),(X,Y,k),(X,y,k)])
  for k in range(x+3,X,6):line([(k,Y,z),(k,Y,H)])
  for k in range(y+3,Y,6):line([(X,k,z),(X,k,H)])
box(-67,-64,143,124,0,4,False)
box(-54,-46,39,49,4,118);box(-51,-43,33,43,122,5,False)
box(-5,-48,39,36,4,178);box(-3,-46,35,32,182,6,False)
box(33,-11,32,38,4,87);box(-20,18,44,31,4,54)
s+=['<g stroke="#c7eaed" opacity=".6" stroke-width=".7"><path d="M40 105h85l53 32M363 204h95m-82-108h58M57 242v22m-11-11h22M426 43v12m-6-6h12"/></g><g font-family="monospace" font-size="8" fill="#c2e1ef" letter-spacing="1"><text x="40" y="99">ALZADO A</text><text x="382" y="198">NIVEL +04</text><text x="355" y="291">ESC. 1:250</text></g></svg>']
open('dist/city.svg','w').write(''.join(s))
