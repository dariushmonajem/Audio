# imports
import re
# files

file = open("input.txt", "r", encoding="utf-8")
content = file.read()
arry_content = content.split
count = len(re.findall(r'\w+',content))
countLine= len(content.splitlines())
with open("input.txt", 'r') as file:
    data = file.read().replace('\n', '')
splitData = data.split()
# search function
def search(pat, txt):
    M = len(pat)
    N = len(txt)
    for i in range(N-M):
        for j in range(M):
            k = j+1
            if(txt[i+j] != pat[j]):
                break
        if(k == M):
            print("Pattern found at index ", i)
def Dsearch(txt):
        searchData = file.read().replace('\n', '')
        searchSplitData = searchData.split()
        for x in searchSplitData:
            
        while (i <count) :
            if splitData[i]  != x:
                
       
print(splitData ) 
print (count)
print(countLine)
