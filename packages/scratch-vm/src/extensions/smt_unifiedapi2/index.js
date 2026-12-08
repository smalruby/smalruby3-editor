const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const Cast = require('../../util/cast');
const log = require('../../util/log');
const formatMessage = require('format-message');  //多言語化のために必要

//ブロックに付けるアイコン
const blockIconURI = 'data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9Im5vIj8+CjwhLS0gQ3JlYXRlZCB3aXRoIElua3NjYXBlIChodHRwOi8vd3d3Lmlua3NjYXBlLm9yZy8pIC0tPgoKPHN2ZwogICB2ZXJzaW9uPSIxLjEiCiAgIGlkPSJzdmcyIgogICB3aWR0aD0iNDAiCiAgIGhlaWdodD0iMzkiCiAgIHZpZXdCb3g9IjAgMCA0MCAzOSIKICAgc29kaXBvZGk6ZG9jbmFtZT0idG1wLnBuZyIKICAgeG1sbnM6aW5rc2NhcGU9Imh0dHA6Ly93d3cuaW5rc2NhcGUub3JnL25hbWVzcGFjZXMvaW5rc2NhcGUiCiAgIHhtbG5zOnNvZGlwb2RpPSJodHRwOi8vc29kaXBvZGkuc291cmNlZm9yZ2UubmV0L0RURC9zb2RpcG9kaS0wLmR0ZCIKICAgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiCiAgIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIKICAgeG1sbnM6c3ZnPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CiAgPGRlZnMKICAgICBpZD0iZGVmczYiIC8+CiAgPHNvZGlwb2RpOm5hbWVkdmlldwogICAgIGlkPSJuYW1lZHZpZXc0IgogICAgIHBhZ2Vjb2xvcj0iI2ZmZmZmZiIKICAgICBib3JkZXJjb2xvcj0iIzAwMDAwMCIKICAgICBib3JkZXJvcGFjaXR5PSIwLjI1IgogICAgIGlua3NjYXBlOnNob3dwYWdlc2hhZG93PSIyIgogICAgIGlua3NjYXBlOnBhZ2VvcGFjaXR5PSIwLjAiCiAgICAgaW5rc2NhcGU6cGFnZWNoZWNrZXJib2FyZD0iMCIKICAgICBpbmtzY2FwZTpkZXNrY29sb3I9IiNkMWQxZDEiIC8+CiAgPGcKICAgICBpbmtzY2FwZTpncm91cG1vZGU9ImxheWVyIgogICAgIGlua3NjYXBlOmxhYmVsPSJJbWFnZSIKICAgICBpZD0iZzgiPgogICAgPGltYWdlCiAgICAgICB3aWR0aD0iNDAiCiAgICAgICBoZWlnaHQ9IjM5IgogICAgICAgcHJlc2VydmVBc3BlY3RSYXRpbz0ibm9uZSIKICAgICAgIHhsaW5rOmhyZWY9ImRhdGE6aW1hZ2UvcG5nO2Jhc2U2NCxpVkJPUncwS0dnb0FBQUFOU1VoRVVnQUFBQ2dBQUFBbkNBWUFBQUI5cUFxNEFBQUFJR05JVWswQUFIb21BQUNBaEFBQStnQUFBSURvCkFBQjFNQUFBNm1BQUFEcVlBQUFYY0p5NlVUd0FBQUFHWWt0SFJBRC9BUDhBLzZDOXA1TUFBQUFIZEVsTlJRZnBDeGdJSUJIdXhmdGoKQUFBQWFuUkZXSFJTWVhjZ2NISnZabWxzWlNCMGVYQmxJR0Z3Y0RFQUNtRndjREVLSUNBZ0lDQWdNelFLTkRrME9USmhNREF3T0RBdwpNREF3TURBeE1EQXpNVEF4TURJd01EQTNNREF3TURBd01XRXdNREF3TURBd01EQXdNREF3TURRM05tWTJaalkzTm1NMk5UQXdNREFLCnAxK0ttUUFBQ2xSSlJFRlVXTVBOV0ZtTUhOVVZQZmRWZFMwOTNlMWVabXVQc1JrYlpJdlljWlN3ZUdWeFpMNGlSWHc2aVJRQlFRZ00KQ1A3SUJ5UWZVVkFTaWNoOEVFVktGTUR3QVNJZ1VNUVNSMkZ6eUREWUFXSXpDQTh4c1djOHU4ZTlUbmRYdmZkdVBtcVo2ckVKQVVHUwpKNDJxcCt2VmUrZWVlKzU1dHd2NFB4LzBlUjhjR1IyRlpkdGljV0ZoWUc1KzN0ZEsxUTRkT3VSdjJyU0pmM2p2dmY5OWdEdXZ1QnllClVqQ0ZXRVhBb09kNWxSLy85SUhWU3V1Zk5adExhWURIQUx3SG91T0dFQjhMSVJiK2VmcDBxMWdvOE0wMzN2amxBcng2K3pZUVlHbm0KSGF6MXJTQzZTaEROWGJSMm5iTm0zYm90eFZKUnJNb1g0S2JUMGpUTnFoREdsQkQwQVlCald1dGp6UHdSRVoyUldqZSt0MitmTkd3Ygoydk8rR0lDN3I3b1NwdXRDdGR2N21Qa1hBSWFJZ3NjME13aUFaZHZJWkxQSTUvUElGNHNvOWZZaVh5Z2ltOHV4YVpwTkljU0NFR0ljCndIR3Q5WEVoeEljQVRnb2hGc2ZIeDcxeXVjdzMzM1RUWndPNFdLdWhrTTBTQUhyb3dJRkxudnY5MHcvN252Zk5DQndEQURNWUFCRUIKek9HS2hKUnB3bkZkWkxJNTVBc0ZsUHI2VU9vdEladkx3WEZjTDVWS1ZZam9sR0VZN3hQUm1KVHlmV1krc1g3OStsUHRkdHUvOXBwcgpZaHptaGNBZFBIZ1FINDZOb1Y2dmIxTmEzNkMxM3BOS3BiN3FoMmxoWmhBUk5BRFdHaVFFRUFJbklrZ3BVYS9YVWF0V01UVTVBUklDCmRzUnlvV0QxOXZYMUYwdTkvZmxDNFlwTU5xdE4wMnhtYzdrLzI0NXpHNERwSkpZTEFuUmNGMU5uemxoSzYrOTdubmZyeE9sVGFMZGEKaU5naklVQVIvVUxFZ0FGQUt4V0FqUmdOZy9BNkhTeDJPbGlZbjhmSjhYR2tMQXV1NjJKVnZpQkt2YjFaMTNYVjJQRmo3dm9ORzdEago4aXZ3NXBHM1B4bWcxaHBNZEpGU2FsZWowY0NaaVVsb3JTRkNNR0FPMkFzMXlKUlFDaEVJaU5rVmhnRWhCQVFSbUJsR09GZjZQbXFlCmgycWxnc25UcDhETTMyTG14anRILzNhWGFZcHF0SnhZQ2U0UEw3eUFUcWNEWnQ0bXBWeS9lUFlzRmhibXdjd0I4QVF6Z2dnZ0NxNHgKUGdyK1FyQnhFRkhnRWF1UmRzTTVJTEpBOUcybDFWN2Y5M0gxOW0wWEJsaXRWR0NhcHEyVTJpT2xkS2ZQVEtMZGFvRkR4bFpXRjBlYgpoc3lDR1VwcjZQQnpCQzZaN2tqSFNpbm9jSzVTQ3FacHJuSWM1d2ZNM0tlVXVqQkF3ekJnR01Zd00rOXNOcHVZbXB3RUFSQkNnTUlVClIyQ2p4YU5yRklBSVdTV2lRQlphQjJCRHRpTHdFZkJvZm05dkwzSzUzUGIrZ1lFcmxaU1lucHZyMXVEdkhua0VsbTJqMDI3dllPYmgKNnJsenFGV3JFR0dWYXEzakt6TUhDNGNBNG5TRjdFYi9yNVJGWEVCRUFUdWhQRXpUaEczYkdGeTlPcmY3MnV1K2M4bkdqWC85WUd4cwpzWXRCMjdiUmJyVjZtUGw2S2FVMVBYVUdYcWNUUkI2eUVPbE1KTFJHSWJzUkUwbnRSYUNTRWtuNkppRXcvSFJQRDdUV0dDaXZobWErCllYWm01ajRybGNwM01XZ1lCa0IwcVZacVcydHBDVE5UVTNGS28rcnNNdXJvKzZRMnc4MUpKR0lQMDgvTUVHSFZSMWJGQUF3aGtNbGsKWU5rTyt2cjdJYVYwSytmT2xUdnR0b3BYT2ZqRUU3QlNLU2lsZGl1bGh1Ym41ckI0OW15ODhFcHc4ZmNKeHBJNmpLK0o0Q0xXWTlBSQp0Smd5VFppbWlVS3BpSjVzRnNJd1BNTXcvdGpwZE9wbU12TG0wbEtPaVBaNnZtOU9uajROMy9PV3RkS1ZJaEY0WHlUMkpMQmtJRkZoCmhOcU43UWZST1U1UVNpSG51Z0FSK2djR1lBVE1UeERSQ0pBdzZ0QzNObW10djlHbzF6QXpQZFZsSjBnd1FRUUlFQmhoNFlScGlvYlcKRElDWFBUR3EvZ3ZZbEdtYTZPbnBnV1ZaS1BiMlFVcUpWQ3IxSmdNZnh6YnoxTk5QNDBkMzNnbGhHTmN3ODhEODdCeXFsY3F5cFVUZwpFbDFNMXk0SklBR29NSW9WQmg0WFZuU1BHYlpsd2JJczVJdEZ1T2swQUxTWStXWFhjVnB6a2MxSTM4ZFBIbjY0cUxXKzN2TThZMnB5CkFyN25CVVVUV2tLeUt1UHFCYUJYRkVPWGxVU3lTRlp2OGg0QU41Mkdac2JnNnRVUVFzQVE0aVFSalRTYlRkeXhmejlFNUdjRVhLYTEKM2xxdjFUQTNNd05oR0YxcFRXb1FDWFB1WWlRY0lxRkJqc3c4MlpxRndSbUdnVXdtQThkMVVlcnRpelQ3cGxKcUlwS09PUGo0NC9qNAo1RWxTekh1MDFyMXpzek9vMTJxQnVGZFlCRWZIV0NoNmtXQXlQbnREWUNJQm5CTHlpTnlBaU9DNkxnelRSS20zRDdadGc0QWxJanJrCmVaNDNQRHdjYURTVlNtSGQ4SEN2SUxyTzkzMmFtcHlFNy91eHBnVFJlVWNUSmRqaTZPaUk3aWZTVEluVUxrOWJUbjBtazRFUUF1VXcKdlVSMGdvamVUcWZUMkw0dGFCWk13elRoZTk1V3BkVFdlcTJHaGZsNUdJYlIzVEdIbStoRU5TZTFHVlN1am0wbE9uTkZHQ1JXQkNpRQpnR21hY0YwWHRtMGpYeWdFVG1BWXJ4aW1PUmsxQ2dBZ3RtemRLdHgwZXBmak9QN2kyWVdaWnFPeHJMc3VwamhlUE9sbEFIZXgxdFgxCkpBS0lxanE2YnpzT1FJUjhzUVRETkFHZ0R1QVZyWlNjbloxZEJqZzVNVUg5ZlgxL1Nwbm1MU09IRDcramxJcnRKYW1ocU9uVVNrR0YKYkhHQ2xiaTZJMURoL2JoWlNIeW5sRUxhZFFFQUErVnl0TllZZ0tOS0tkeTVmMys4cHJsM3p4NjE2Nm9yRDdQV1djTXdibGxwRjhsMgp2c3Rra3l4M3phSGdsRWtVUmRpUXhzVmttQ1lzMjRianVzZ1hDcEhlWHlWZ1ZtbmR0WmVJQUZtbVdXZm1wOERjcExBd2xKVG5zU1NFCmlObU1yU1I1N29LWDd5VTJDekFIQWFmVGFRakRRRi8vQUd6SGdXRVladzBoRHBtcGxCb1pHVGtmNE9IUnR5RzFocFR5UmNkeFhoMHMKbHpGWUxxTllLaUdkVHNNUUlnQ2MyRENTd0VvTFdRYUt1SGtJNWdROXBSQUNQWmtNRE1OQWVXZ29rSTloSEdQbTl6cWVoNGNPSE9nQwoyTlVzRkV2RmhkWlM2MWRTcWN2eStjS3draEphQjVwVFVxTGRic1AzZlVncDRYdGVVQ1NoSjhZV0V6WVhVUnNWYXpCc2FvMndNZTNwCnlXQlZQZzhDV0FqeHlva1RKODVlZlBIRldEbU02TU9weVRNb1pETTRQSHJrNUYxMzM5MjRkT1BHdmNXKzNsUzZwd2VwVkNyb2VDMGIKNlhRUE10a3NNcGtNWE5kRnlySzZUeG9HR04xdFdNU2MxaHcvdDJidDJuWjVhSWlZZVJITVB5K1ZTcWUrdTIvZmVRQzdHdGJSZC8rTwoxOTk0UTVtbU9UNDlQZDFPMmJiYjF6OEFab2J2ZVZocU5sR3RWbEdyVk5Cc05OQnFMVUZLQ2EwVXBGS1F2bzlPcHhNdzdYbVFVaTVYCnJ0WndIUWZGWWhIMWVsMzk0NlB4MzI3ZnZYdW9YcTliVXNyalhUOExQZ2tnQUNpbFFFUlRTcW1Yd2Z4MUVtSVFSQm5MY1lSbDJ5aVUKU3NGUFNLWFFiclZRclZaUk9iZUllcldHcFdZVHZ1OEZ2OWFVZ3VkNThFUFFsbVVobDh1aDJXaWdXcW5NTFN3c1BERXdPRGpmazhuMAp0SmVXS2luTHVpREE4OTdOdlBqU1MzQWNSOHpNektRQmxJVVFHNWo1TWdCYkdOaE13RVZLcVlJUXdvclRDa0JwRGIvVFFhUFJRTDFXClE3MVdSYjFXUTdQUlFLZlRnWklTMVVvRnJWWnJnWmwvRGFJSHdOeDg0NjFSL0x2eHFXKzNubm4yV2JpdVM5VnExVElNbzZTWjF5b3AKdjBKRVd6VHpaZ0xXQStobklBMW1TbGEybEJMenN6TkhuMy9tbVdOU3lnMnM5UlFSUFVaRXJ3SlllbjNrclUvYi9yTy9ZYjM3bm52dwp5d2NmeEpOUFBta3lrTlZhcnhaQ1hFcEVtNW41YXdBdVllWTFSTFNLbWMxQ29mRFkwZEhSTzE1NC9ybVVhWnBldTduVVROazIvK1hJCmtmOW92OC85Q2pnNUhubjBVZFRyZFZFdWx4MHBaUW5BQm1iZXJMWGVVaXFWM2gxYXMrWTMxVXJGMzdWejUyZGUrd3NCdUhMY2QvLzkKZVAyMTEraTIyMjgzQndZSDBXbTFmRHVYdzNVN2Rud1oyLzF2eDc4QTZkcnNwcXVoRVlRQUFBQWxkRVZZZEdSaGRHVTZZM0psWVhSbApBREl3TWpVdE1URXRNalJVTURnNk1UVTZNVGdyTURBNk1EQjNmSDk4QUFBQUpYUkZXSFJrWVhSbE9tMXZaR2xtZVFBeU1ESTFMVEV4CkxUSTBWREE0T2pFMU9qRTRLekF3T2pBd0JpSEh3QUFBQUFCSlJVNUVya0pnZ2c9PQoiCiAgICAgICBpZD0iaW1hZ2UxMCIgLz4KICA8L2c+Cjwvc3ZnPgo='

//メニューに付けるアイコン
const menuIconURI = 'data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9Im5vIj8+CjwhLS0gQ3JlYXRlZCB3aXRoIElua3NjYXBlIChodHRwOi8vd3d3Lmlua3NjYXBlLm9yZy8pIC0tPgoKPHN2ZwogICB2ZXJzaW9uPSIxLjEiCiAgIGlkPSJzdmcyIgogICB3aWR0aD0iNDAiCiAgIGhlaWdodD0iMzkiCiAgIHZpZXdCb3g9IjAgMCA0MCAzOSIKICAgc29kaXBvZGk6ZG9jbmFtZT0idG1wLnBuZyIKICAgeG1sbnM6aW5rc2NhcGU9Imh0dHA6Ly93d3cuaW5rc2NhcGUub3JnL25hbWVzcGFjZXMvaW5rc2NhcGUiCiAgIHhtbG5zOnNvZGlwb2RpPSJodHRwOi8vc29kaXBvZGkuc291cmNlZm9yZ2UubmV0L0RURC9zb2RpcG9kaS0wLmR0ZCIKICAgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiCiAgIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIKICAgeG1sbnM6c3ZnPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CiAgPGRlZnMKICAgICBpZD0iZGVmczYiIC8+CiAgPHNvZGlwb2RpOm5hbWVkdmlldwogICAgIGlkPSJuYW1lZHZpZXc0IgogICAgIHBhZ2Vjb2xvcj0iI2ZmZmZmZiIKICAgICBib3JkZXJjb2xvcj0iIzAwMDAwMCIKICAgICBib3JkZXJvcGFjaXR5PSIwLjI1IgogICAgIGlua3NjYXBlOnNob3dwYWdlc2hhZG93PSIyIgogICAgIGlua3NjYXBlOnBhZ2VvcGFjaXR5PSIwLjAiCiAgICAgaW5rc2NhcGU6cGFnZWNoZWNrZXJib2FyZD0iMCIKICAgICBpbmtzY2FwZTpkZXNrY29sb3I9IiNkMWQxZDEiIC8+CiAgPGcKICAgICBpbmtzY2FwZTpncm91cG1vZGU9ImxheWVyIgogICAgIGlua3NjYXBlOmxhYmVsPSJJbWFnZSIKICAgICBpZD0iZzgiPgogICAgPGltYWdlCiAgICAgICB3aWR0aD0iNDAiCiAgICAgICBoZWlnaHQ9IjM5IgogICAgICAgcHJlc2VydmVBc3BlY3RSYXRpbz0ibm9uZSIKICAgICAgIHhsaW5rOmhyZWY9ImRhdGE6aW1hZ2UvcG5nO2Jhc2U2NCxpVkJPUncwS0dnb0FBQUFOU1VoRVVnQUFBQ2dBQUFBbkNBWUFBQUI5cUFxNEFBQUFJR05JVWswQUFIb21BQUNBaEFBQStnQUFBSURvCkFBQjFNQUFBNm1BQUFEcVlBQUFYY0p5NlVUd0FBQUFHWWt0SFJBRC9BUDhBLzZDOXA1TUFBQUFIZEVsTlJRZnBDeGdJSUJIdXhmdGoKQUFBQWFuUkZXSFJTWVhjZ2NISnZabWxzWlNCMGVYQmxJR0Z3Y0RFQUNtRndjREVLSUNBZ0lDQWdNelFLTkRrME9USmhNREF3T0RBdwpNREF3TURBeE1EQXpNVEF4TURJd01EQTNNREF3TURBd01XRXdNREF3TURBd01EQXdNREF3TURRM05tWTJaalkzTm1NMk5UQXdNREFLCnAxK0ttUUFBQ2xSSlJFRlVXTVBOV0ZtTUhOVVZQZmRWZFMwOTNlMWVabXVQc1JrYlpJdlljWlN3ZUdWeFpMNGlSWHc2aVJRQlFRZ00KQ1A3SUJ5UWZVVkFTaWNoOEVFVktGTUR3QVNJZ1VNUVNSMkZ6eUREWUFXSXpDQTh4c1djOHU4ZTlUbmRYdmZkdVBtcVo2ckVKQVVHUwpKNDJxcCt2VmUrZWVlKzU1dHd2NFB4LzBlUjhjR1IyRlpkdGljV0ZoWUc1KzN0ZEsxUTRkT3VSdjJyU0pmM2p2dmY5OWdEdXZ1QnllClVqQ0ZXRVhBb09kNWxSLy85SUhWU3V1Zk5adExhWURIQUx3SG91T0dFQjhMSVJiK2VmcDBxMWdvOE0wMzN2amxBcng2K3pZUVlHbm0KSGF6MXJTQzZTaEROWGJSMm5iTm0zYm90eFZKUnJNb1g0S2JUMGpUTnFoREdsQkQwQVlCald1dGp6UHdSRVoyUldqZSt0MitmTkd3Ygoydk8rR0lDN3I3b1NwdXRDdGR2N21Qa1hBSWFJZ3NjME13aUFaZHZJWkxQSTUvUElGNHNvOWZZaVh5Z2ltOHV4YVpwTkljU0NFR0ljCndIR3Q5WEVoeEljQVRnb2hGc2ZIeDcxeXVjdzMzM1RUWndPNFdLdWhrTTBTQUhyb3dJRkxudnY5MHcvN252Zk5DQndEQURNWUFCRUIKek9HS2hKUnB3bkZkWkxJNTVBc0ZsUHI2VU9vdEladkx3WEZjTDVWS1ZZam9sR0VZN3hQUm1KVHlmV1krc1g3OStsUHRkdHUvOXBwcgpZaHptaGNBZFBIZ1FINDZOb1Y2dmIxTmEzNkMxM3BOS3BiN3FoMmxoWmhBUk5BRFdHaVFFRUFJbklrZ3BVYS9YVWF0V01UVTVBUklDCmRzUnlvV0QxOXZYMUYwdTkvZmxDNFlwTU5xdE4wMnhtYzdrLzI0NXpHNERwSkpZTEFuUmNGMU5uemxoSzYrOTdubmZyeE9sVGFMZGEKaU5naklVQVIvVUxFZ0FGQUt4V0FqUmdOZy9BNkhTeDJPbGlZbjhmSjhYR2tMQXV1NjJKVnZpQkt2YjFaMTNYVjJQRmo3dm9ORzdEago4aXZ3NXBHM1B4bWcxaHBNZEpGU2FsZWowY0NaaVVsb3JTRkNNR0FPMkFzMXlKUlFDaEVJaU5rVmhnRWhCQVFSbUJsR09GZjZQbXFlCmgycWxnc25UcDhETTMyTG14anRILzNhWGFZcHF0SnhZQ2U0UEw3eUFUcWNEWnQ0bXBWeS9lUFlzRmhibXdjd0I4QVF6Z2dnZ0NxNHgKUGdyK1FyQnhFRkhnRWF1UmRzTTVJTEpBOUcybDFWN2Y5M0gxOW0wWEJsaXRWR0NhcHEyVTJpT2xkS2ZQVEtMZGFvRkR4bFpXRjBlYgpoc3lDR1VwcjZQQnpCQzZaN2tqSFNpbm9jSzVTQ3FacHJuSWM1d2ZNM0tlVXVqQkF3ekJnR01Zd00rOXNOcHVZbXB3RUFSQkNnTUlVClIyQ2p4YU5yRklBSVdTV2lRQlphQjJCRHRpTHdFZkJvZm05dkwzSzUzUGIrZ1lFcmxaU1lucHZyMXVEdkhua0VsbTJqMDI3dllPYmgKNnJsenFGV3JFR0dWYXEzakt6TUhDNGNBNG5TRjdFYi9yNVJGWEVCRUFUdWhQRXpUaEczYkdGeTlPcmY3MnV1K2M4bkdqWC85WUd4cwpzWXRCMjdiUmJyVjZtUGw2S2FVMVBYVUdYcWNUUkI2eUVPbE1KTFJHSWJzUkUwbnRSYUNTRWtuNkppRXcvSFJQRDdUV0dDaXZobWErCllYWm01ajRybGNwM01XZ1lCa0IwcVZacVcydHBDVE5UVTNGS28rcnNNdXJvKzZRMnc4MUpKR0lQMDgvTUVHSFZSMWJGQUF3aGtNbGsKWU5rTyt2cjdJYVYwSytmT2xUdnR0b3BYT2ZqRUU3QlNLU2lsZGl1bGh1Ym41ckI0OW15ODhFcHc4ZmNKeHBJNmpLK0o0Q0xXWTlBSQp0Smd5VFppbWlVS3BpSjVzRnNJd1BNTXcvdGpwZE9wbU12TG0wbEtPaVBaNnZtOU9uajROMy9PV3RkS1ZJaEY0WHlUMkpMQmtJRkZoCmhOcU43UWZST1U1UVNpSG51Z0FSK2djR1lBVE1UeERSQ0pBdzZ0QzNObW10djlHbzF6QXpQZFZsSjBnd1FRUUlFQmhoNFlScGlvYlcKRElDWFBUR3EvZ3ZZbEdtYTZPbnBnV1ZaS1BiMlFVcUpWQ3IxSmdNZnh6YnoxTk5QNDBkMzNnbGhHTmN3ODhEODdCeXFsY3F5cFVUZwpFbDFNMXk0SklBR29NSW9WQmg0WFZuU1BHYlpsd2JJczVJdEZ1T2swQUxTWStXWFhjVnB6a2MxSTM4ZFBIbjY0cUxXKzN2TThZMnB5CkFyN25CVVVUV2tLeUt1UHFCYUJYRkVPWGxVU3lTRlp2OGg0QU41Mkdac2JnNnRVUVFzQVE0aVFSalRTYlRkeXhmejlFNUdjRVhLYTEKM2xxdjFUQTNNd05oR0YxcFRXb1FDWFB1WWlRY0lxRkJqc3c4MlpxRndSbUdnVXdtQThkMVVlcnRpelQ3cGxKcUlwS09PUGo0NC9qNAo1RWxTekh1MDFyMXpzek9vMTJxQnVGZFlCRWZIV0NoNmtXQXlQbnREWUNJQm5CTHlpTnlBaU9DNkxnelRSS20zRDdadGc0QWxJanJrCmVaNDNQRHdjYURTVlNtSGQ4SEN2SUxyTzkzMmFtcHlFNy91eHBnVFJlVWNUSmRqaTZPaUk3aWZTVEluVUxrOWJUbjBtazRFUUF1VXcKdlVSMGdvamVUcWZUMkw0dGFCWk13elRoZTk1V3BkVFdlcTJHaGZsNUdJYlIzVEdIbStoRU5TZTFHVlN1am0wbE9uTkZHQ1JXQkNpRQpnR21hY0YwWHRtMGpYeWdFVG1BWXJ4aW1PUmsxQ2dBZ3RtemRLdHgwZXBmak9QN2kyWVdaWnFPeHJMc3VwamhlUE9sbEFIZXgxdFgxCkpBS0lxanE2YnpzT1FJUjhzUVRETkFHZ0R1QVZyWlNjbloxZEJqZzVNVUg5ZlgxL1Nwbm1MU09IRDcramxJcnRKYW1ocU9uVVNrR0YKYkhHQ2xiaTZJMURoL2JoWlNIeW5sRUxhZFFFQUErVnl0TllZZ0tOS0tkeTVmMys4cHJsM3p4NjE2Nm9yRDdQV1djTXdibGxwRjhsMgp2c3Rra3l4M3phSGdsRWtVUmRpUXhzVmttQ1lzMjRianVzZ1hDcEhlWHlWZ1ZtbmR0WmVJQUZtbVdXZm1wOERjcExBd2xKVG5zU1NFCmlObU1yU1I1N29LWDd5VTJDekFIQWFmVGFRakRRRi8vQUd6SGdXRVladzBoRHBtcGxCb1pHVGtmNE9IUnR5RzFocFR5UmNkeFhoMHMKbHpGWUxxTllLaUdkVHNNUUlnQ2MyRENTd0VvTFdRYUt1SGtJNWdROXBSQUNQWmtNRE1OQWVXZ29rSTloSEdQbTl6cWVoNGNPSE9nQwoyTlVzRkV2RmhkWlM2MWRTcWN2eStjS3draEphQjVwVFVxTGRic1AzZlVncDRYdGVVQ1NoSjhZV0V6WVhVUnNWYXpCc2FvMndNZTNwCnlXQlZQZzhDV0FqeHlva1RKODVlZlBIRldEbU02TU9weVRNb1pETTRQSHJrNUYxMzM5MjRkT1BHdmNXKzNsUzZwd2VwVkNyb2VDMGIKNlhRUE10a3NNcGtNWE5kRnlySzZUeG9HR04xdFdNU2MxaHcvdDJidDJuWjVhSWlZZVJITVB5K1ZTcWUrdTIvZmVRQzdHdGJSZC8rTwoxOTk0UTVtbU9UNDlQZDFPMmJiYjF6OEFab2J2ZVZocU5sR3RWbEdyVk5Cc05OQnFMVUZLQ2EwVXBGS1F2bzlPcHhNdzdYbVFVaTVYCnJ0WndIUWZGWWhIMWVsMzk0NlB4MzI3ZnZYdW9YcTliVXNyalhUOExQZ2tnQUNpbFFFUlRTcW1Yd2Z4MUVtSVFSQm5MY1lSbDJ5aVUKU3NGUFNLWFFiclZRclZaUk9iZUllcldHcFdZVHZ1OEZ2OWFVZ3VkNThFUFFsbVVobDh1aDJXaWdXcW5NTFN3c1BERXdPRGpmazhuMAp0SmVXS2luTHVpREE4OTdOdlBqU1MzQWNSOHpNektRQmxJVVFHNWo1TWdCYkdOaE13RVZLcVlJUXdvclRDa0JwRGIvVFFhUFJRTDFXClE3MVdSYjFXUTdQUlFLZlRnWklTMVVvRnJWWnJnWmwvRGFJSHdOeDg0NjFSL0x2eHFXKzNubm4yV2JpdVM5VnExVElNbzZTWjF5b3AKdjBKRVd6VHpaZ0xXQStobklBMW1TbGEybEJMenN6TkhuMy9tbVdOU3lnMnM5UlFSUFVaRXJ3SlllbjNrclUvYi9yTy9ZYjM3bm52dwp5d2NmeEpOUFBta3lrTlZhcnhaQ1hFcEVtNW41YXdBdVllWTFSTFNLbWMxQ29mRFkwZEhSTzE1NC9ybVVhWnBldTduVVROazIvK1hJCmtmOW92OC85Q2pnNUhubjBVZFRyZFZFdWx4MHBaUW5BQm1iZXJMWGVVaXFWM2gxYXMrWTMxVXJGMzdWejUyZGUrd3NCdUhMY2QvLzkKZVAyMTEraTIyMjgzQndZSDBXbTFmRHVYdzNVN2Rud1oyLzF2eDc4QTZkcnNwcXVoRVlRQUFBQWxkRVZZZEdSaGRHVTZZM0psWVhSbApBREl3TWpVdE1URXRNalJVTURnNk1UVTZNVGdyTURBNk1EQjNmSDk4QUFBQUpYUkZXSFJrWVhSbE9tMXZaR2xtZVFBeU1ESTFMVEV4CkxUSTBWREE0T2pFMU9qRTRLekF3T2pBd0JpSEh3QUFBQUFCSlJVNUVya0pnZ2c9PQoiCiAgICAgICBpZD0iaW1hZ2UxMCIgLz4KICA8L2c+Cjwvc3ZnPgo='
//メニュー定義
const Unifiedapi2Menus = {
    menuGPIOdirection: {
        items: [
            { text: 'GPIO::OUT', value: 'GPIO::OUT' },
            { text: 'GPIO::IN',  value: 'GPIO::IN' },
	    { text: 'GPIO::IN|GPIO::PULL_UP',   value: 'GPIO::IN|GPIO::PULL_UP' },
	    { text: 'GPIO::IN|GPIO::PULL_DOWN', value: 'GPIO::IN|GPIO::PULL_DOWN' }
	]
    },
    menuUARTbuffer: {
        items: [
            { text: 'TX', value: 'clear_tx_buffer' },
            { text: 'RX', value: 'clear_rx_buffer' }
	]
    },
    menuTools: {
        items: [
	    { text: '.to_s',     value: 'to_s' },
            { text: '.to_s(16)', value: 'to_s(16)' },
	    { text: '.ord',      value: 'ord' },
            { text: '.bytes',    value: 'bytes' },
	    { text: '.split',    value: 'split(",")' },
	    { text: '.size',     value: 'size' }
	]
    }
};

function createMenuItems(menuKey) {
    return Unifiedapi2Menus[menuKey].items.map(item => ({
        text: item.text || formatMessage({ id: item.id, default: item.default }),
        value: item.value
    }));
}

//クラス定義
class Unifiedapi2 {
    constructor (runtime) {
        this.runtime = runtime;
    }

    getInfo () {
        return {
            id: 'unifiedapi2',
            name:formatMessage({ id: 'unifiedapi2.name', default: 'Unifiedapi2' }),
            menuIconURI: menuIconURI,
            blockIconURI: blockIconURI,
	    color1: '#4CBFE6',
	    color2: '#45AABF',
	    color3: '#2E8EB8',
	    blocks: [
                {
                    opcode :'gpio_init',
                    text: formatMessage({
                        id: 'unifiedapi2.gpio_init',
                        default:'Initialize GPIO: [INSTANCE] = GPIO.new(pin: [PIN], mode: [DIRECTION])',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        PIN: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 13
                        },
                        DIRECTION: {
                            type: ArgumentType.STRING,
                            menu: 'menuGPIOdirection'
                        },
			INSTANCE:{
			    type: ArgumentType.STRING,
			    defaultValue: 'gpio'
			}			
                    }
                },
                {
                    opcode :'gpio_write',
                    text: formatMessage({
			id: 'unifiedapi2.gpio_write',
                        default:'Write GPIO: [INSTANCE].write([VALUE])',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        VALUE: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 1
                        },
			INSTANCE:{
			    type: ArgumentType.STRING,
			    defaultValue: 'gpio'
			}
                    }
                },
                {                    
                    opcode :'gpio_read',
                    text: formatMessage({
			id: 'unifiedapi2.gpio_read',
                        default:'Read GPIO: [INSTANCE].read',
                    }),
                    blockType:BlockType.REPORTER,
                    arguments: {
			INSTANCE:{
			    type: ArgumentType.STRING,
			    defaultValue: 'gpio'
			}
                    }
                },
                {                    
                    opcode :'pwm_init',
                    text: formatMessage({
                        id: 'unifiedapi2.pwm_init',
                        default:'Initialize PWM: [INSTANCE] = PWM.new(pin: [PIN], timer: [TIMER], frequency: [FREQ] Hz, duty cycle: [DUTY] %)',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        PIN: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 15
                        },
                        TIMER: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 0
                        },
                        FREQ: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 1000
                        },
                        DUTY: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 0
                        },
			INSTANCE:{
			    type: ArgumentType.STRING,
			    defaultValue: 'pwm'
			}			
                    }
                },
                {                    
                    opcode :'pwm_duty',
                    text: formatMessage({
                        id: 'unifiedapi2.pwm_duty',
                        default:'Set PWM duty cycle: [INSTANCE].duty([DUTY] %)',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'pwm'
                        },                        
                        DUTY: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 100
                        },
                        
                    }
                },
                {
                    opcode :'pwm_frequency',
                    text: formatMessage({
                        id: 'unifiedapi2.pwm_frequency',
                        default:'Set PWM frequency: [INSTANCE].frequency([FREQ] Hz)',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'pwm'
                        },                        
                        FREQ: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 440
                        },
                        
                    }
                },
                {
                    opcode :'pwm_pulse',
                    text: formatMessage({
                        id: 'unifiedapi2.pwm_pulse',
                        default:'Set PWM pulse width: [INSTANCE].width_us([PULSE] us)',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'pwm'
                        },                        
                        PULSE: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 1000
                        },
                        
                    }
                },
                {                    
                    opcode :'adc_init',
                    text: formatMessage({
                        id: 'unifiedapi2.adc_init',
                        default:'Initialize ADC: [INSTANCE] = ADC.new(pin: [PIN])',
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        PIN: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 39
                        },
			INSTANCE:{
			    type: ArgumentType.STRING,
			    defaultValue: 'adc'
			}
                    }
                },
                {
                    opcode :'adc_raw',
                    text: formatMessage({
                        id: 'unifiedapi2.adc_raw',
                        default:'Read ADC (raw value): [INSTANCE].read_raw',
                    }),
                    blockType:BlockType.REPORTER,
                    arguments: {                     
                        INSTANCE: {
			    type: ArgumentType.STRING,    
                            defaultValue: 'adc'
                        },
                    }
                },
                {
                    opcode :'adc_volt',
                    text: formatMessage({
                        id: 'unifiedapi2.adc_volt',
                        default:'Read ADC (voltage): [INSTANCE].read',
                    }),
                    blockType:BlockType.REPORTER,
                    arguments: {                     
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'adc'
                        },
                    }
                },
                {
                    opcode: 'i2c_init',
                    text: formatMessage({
                        id: 'Initialize I2C: [INSTANCE] = I2C.new(SDA: [SDA], SCL: [SCL])',
                        default: 'I2C: setup named [INSTANCE]' 
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {                     
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'i2c'
                        },
                        SDA: {
                            type: ArgumentType.NUMBER, 
                            defaultValue: 21
                        },
                        SCL: {
                            type: ArgumentType.NUMBER, 
                            defaultValue: 22
                        }
                    }
                },
                {
                    opcode: 'i2c_write',
                    text: formatMessage({
                        id: 'unifiedapi2.i2c_write',
                        default: 'Write I2C: [INSTANCE].write(I2C address: [ADDR], [HEX1], [HEX2])'
                    }),		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
			    type: ArgumentType.STRING,
                            defaultValue: 'i2c'
			},
			ADDR: {
                            type: ArgumentType.STRING, 
                            defaultValue: '0x00'
                        },
                        HEX1: {
                            type: ArgumentType.STRING, 
                            defaultValue: '0x00'
                        },
                        HEX2: {
                            type: ArgumentType.STRING, 
                            defaultValue: '-'
                        }
                    }
                },
                {
                    opcode: 'i2c_read',
                    text: formatMessage({
                        id: 'unifiedapi2.i2c_read',
                        default: 'Read I2C: [INSTANCE].read(I2C address: [ADDR], number of bytes: [BYTES], register address: [HEX])'
                    }),	    
                    blockType: BlockType.REPORTER,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'i2c'
			},
			ADDR: {
                            type: ArgumentType.STRING, 
                            defaultValue: '0x00'
                        },
			BYTES: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 1
                        },
                        HEX: {
                            type: ArgumentType.STRING, 
                            defaultValue: '-'                            
                        }
                    }
                },
                {
                    opcode: 'spi_init',
                    text: formatMessage({
                        id: 'unifiedapi2.spi_init',
                        default: 'Initialize SPI: [INSTANCE] = SPI.new(MISO: [MISO], MOSI: [MOSI], SCLK: [SCLK])' 
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'spi'
			},
                        MISO: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 19
                        },
                        MOSI: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 23
                        },
			SCLK: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 18
                        }
                    }
                },
                {
                    opcode: 'spi_write',
                    text: formatMessage({
                        id: 'unifiedapi2.spi_write',
                        default: 'Write SPI: [INSTANCE].write([HEX1], [HEX2])'
                    }),		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'spi'
			},
                        HEX1: {
                            type: ArgumentType.STRING, 
                            defaultValue: '0x00'
                        },
                        HEX2: {
                            type: ArgumentType.STRING, 
                            defaultValue: '0x00'
                        }
                    }
                },
                {
                    opcode: 'spi_read',
                    text: formatMessage({
                        id: 'unifiedapi2.spi_read',
                        default: 'Read SPI: [INSTANCE].read(number of bytes: [BYTES])'
                    }),		    		    
                    blockType: BlockType.REPORTER,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'spi'
			},			
			BYTES: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 1
                        }
                    }
                },
                {
                    opcode: 'uart_init',
                    text: formatMessage({
                        id: 'unifiedapi2.uart_init',
                        default: 'Initialize UART: [INSTANCE] = UART.new(ID: [UART], baud rate: [RATE])',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'uart'
			},			
                        UART: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 2
			},
                        RATE: {
                            type: ArgumentType.NUMBER,
                            defaultValue: 9600
			}			
                    }
                },
                {
                    opcode: 'uart_puts',
                    text: formatMessage({
                        id: 'unifiedapi2.uart_puts',
                        default: 'Send UART data: [INSTANCE].puts([COMM])',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'uart'
			},			
                        COMM: {
                            type: ArgumentType.STRING,
                            defaultValue: "Output String"
                        }
                    }
                },
                {
                    opcode: 'uart_gets',
                    text: formatMessage({
                        id: 'unifiedapi2.uart_gets',
                        default: 'Receive UART data: [INSTANCE].gets',
                    }),		    		    
                    blockType: BlockType.REPORTER,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'uart'
			}
                    }
                },		
                {
                    opcode: 'uart_clear',
                    text: formatMessage({
                        id: 'unifiedapi2.uart_clear',
                        default: 'Clear UART buffer: [INSTANCE].clear_[TXRX]_buffer',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        INSTANCE: {
                            type: ArgumentType.STRING,
                            defaultValue: 'uart'
			},
                        TXRX: {
                            type: ArgumentType.STRING,
                            menu: 'menuUARTbuffer'
			}
                    }
                },		
                {
                    opcode: 'num16',
                    text: formatMessage({
                        id: 'unifiedapi2.num16',
                        default: ' 0x[NUM]'
                    }),
                    blockType: BlockType.REPORTER,
                    arguments: {
			NUM: {
                            type: ArgumentType.STRING,
                            defaultValue: '77'
                        }
                    }
                },
                {
                    opcode: 'tools',
                    text: formatMessage({
                        id: 'unifiedapi2.tools',
                        default: '[STR][TOOL]'
                    }),
                    blockType: BlockType.REPORTER,
                    arguments: {
			STR: {
                            type: ArgumentType.STRING,
                            defaultValue: 'string'
                        },
			TOOL: {
                            type: ArgumentType.STRING,
                            menu: 'menuTools'
                        }
                    }
                },
	    ],
            menus: {
                menuGPIOdirection:  { acceptReporters: false, items: createMenuItems('menuGPIOdirection') },
                menuUARTbuffer:  { acceptReporters: false, items: createMenuItems('menuUARTbuffer') },
                menuTools:  { acceptReporters: false, items: createMenuItems('menuTools') }
            }    
        };
    }

    // ブロックがクリックされた時の挙動．何もしない．   
    gpio_init(){}
    gpio_output_init () {}
    gpio_write () {}
    gpio_input_init () {}
    gpio_read () {}
    pwm_init () {} 
    pwm_duty () {}
    pwm_frequency () {}
    pwm_pulse () {}
    adc_init () {}
    adc_raw () {}    
    adc_volt () {}    
    i2c_init () {}
    i2c_write () {}
    i2c_read () {}
    uart_init () {}
    uart_puts () {}    
    uart_gets () {}    
    uart_clear () {}    
    spi_init () {}
    spi_write () {}
    spi_read () {}
    num16 () {}    
    tools () {}
    puts () {}
    p () {}
}

module.exports = Unifiedapi2
