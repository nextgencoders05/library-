"""Decode the A4 sample using PyMuPDF and the ZXing-C 2.3 grayscale reader."""
import sys
import ctypes as C
from pathlib import Path
import fitz
lib=C.CDLL("libZXing.so.3")
ptr=C.c_void_p
def call(name,restype,*args):
    f=getattr(lib,"ZXing_"+name)
    f.restype=restype
    f.argtypes=list(args)
    return f
view=call("ImageView_new",ptr,ptr,C.c_int,C.c_int,C.c_uint32,C.c_int,C.c_int)
options=call("ReaderOptions_new",ptr)()
read=call("ReadBarcodes",ptr,ptr,ptr)
at=call("Barcodes_at",ptr,ptr,C.c_int)
length=call("Barcodes_size",C.c_int,ptr)
text=call("Barcode_text",C.c_char_p,ptr)
doc=fitz.open(sys.argv[1])
assert 'Scan to return' in doc[0].get_text()
image=doc[0].get_pixmap(matrix=fitz.Matrix(2,2),colorspace=fitz.csGRAY,alpha=False)
pixels=image.samples
v=view(pixels,image.width,image.height,0x01000000,image.stride,1)
results=read(v,options)
decoded={text(at(results,i)).decode() for i in range(length(results))}
assert len(decoded)==1 and next(iter(decoded)).startswith("LIB-R-"),decoded
print(next(iter(decoded)))
