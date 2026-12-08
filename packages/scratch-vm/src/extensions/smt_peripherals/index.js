const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const Cast = require('../../util/cast');
const log = require('../../util/log');
const formatMessage = require('format-message');  //多言語化のために必要

//ブロックに付けるアイコン
const blockIconURI = 'data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9Im5vIj8+CjwhLS0gQ3JlYXRlZCB3aXRoIElua3NjYXBlIChodHRwOi8vd3d3Lmlua3NjYXBlLm9yZy8pIC0tPgoKPHN2ZwogICB2ZXJzaW9uPSIxLjEiCiAgIGlkPSJzdmcyIgogICB3aWR0aD0iNDAiCiAgIGhlaWdodD0iNDAiCiAgIHZpZXdCb3g9IjAgMCA0MCA0MCIKICAgc29kaXBvZGk6ZG9jbmFtZT0idG1wLnBuZyIKICAgeG1sbnM6aW5rc2NhcGU9Imh0dHA6Ly93d3cuaW5rc2NhcGUub3JnL25hbWVzcGFjZXMvaW5rc2NhcGUiCiAgIHhtbG5zOnNvZGlwb2RpPSJodHRwOi8vc29kaXBvZGkuc291cmNlZm9yZ2UubmV0L0RURC9zb2RpcG9kaS0wLmR0ZCIKICAgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiCiAgIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIKICAgeG1sbnM6c3ZnPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CiAgPGRlZnMKICAgICBpZD0iZGVmczYiIC8+CiAgPHNvZGlwb2RpOm5hbWVkdmlldwogICAgIGlkPSJuYW1lZHZpZXc0IgogICAgIHBhZ2Vjb2xvcj0iI2ZmZmZmZiIKICAgICBib3JkZXJjb2xvcj0iIzAwMDAwMCIKICAgICBib3JkZXJvcGFjaXR5PSIwLjI1IgogICAgIGlua3NjYXBlOnNob3dwYWdlc2hhZG93PSIyIgogICAgIGlua3NjYXBlOnBhZ2VvcGFjaXR5PSIwLjAiCiAgICAgaW5rc2NhcGU6cGFnZWNoZWNrZXJib2FyZD0iMCIKICAgICBpbmtzY2FwZTpkZXNrY29sb3I9IiNkMWQxZDEiIC8+CiAgPGcKICAgICBpbmtzY2FwZTpncm91cG1vZGU9ImxheWVyIgogICAgIGlua3NjYXBlOmxhYmVsPSJJbWFnZSIKICAgICBpZD0iZzgiPgogICAgPGltYWdlCiAgICAgICB3aWR0aD0iNDAiCiAgICAgICBoZWlnaHQ9IjQwIgogICAgICAgcHJlc2VydmVBc3BlY3RSYXRpbz0ibm9uZSIKICAgICAgIHhsaW5rOmhyZWY9ImRhdGE6aW1hZ2UvcG5nO2Jhc2U2NCxpVkJPUncwS0dnb0FBQUFOU1VoRVVnQUFBQ2dBQUFBb0NBSUFBQUFEbkM4NkFBQUFCR2RCVFVFQUFMR1BDL3hoQlFBQUFDQmpTRkpOCkFBQjZKZ0FBZ0lRQUFQb0FBQUNBNkFBQWRUQUFBT3BnQUFBNm1BQUFGM0NjdWxFOEFBQUFCbUpMUjBRQS93RC9BUCtndmFlVEFBQUEKQjNSSlRVVUg2UXNZQ0NJaVl5UDQ5d0FBRFg5SlJFRlVXTU5GbU5lVEhFZHl4citzcXA3dW1SN3YxMkVkZHJFd0MwTUdhRVR4SHU0dQpUZy9VZy81YXZVakJDeDNGSTNrZ1FSQ0VXYXozT3p2ZTlNeTBxMG85ek9EVTBTOGRVWlgxWlZaV1ZQOCswaVlBMk1BQVpHQVJTTUlRCk13eUJBU2tObVFnaGdTeFlBR25FREpJc0JJZ3BCcGhBQm1TTUlBZ2lZbWhBTTRGZ0dLUmhBYkNncFFHekJNQWlCa0dCQ1FBUk1ZaVkKOFBGaEJvZ0FCa05BQUFBQllQQnNLQUZNREVBd1pnRkF6R0FRQ0JDelZXY2hDQ0FRRThBQUdDQ0F5WVFhQko1Tk53UUFaQUJvRWd3UQpTREFEQm1BUWdRbUdpRUdDQVEzSTJVSk1ER0l3aUFVenlHQWVrL0F4c1hrNjg1ZFlBVFQvSklBWXpNeGdJZ01Ba01RRXhpd1E0Mk5CCnlJQm5tYzNrejRMK2Y3a0lOS3NaUUF5QW1KZ0l6RHdYd2FSSS9qTjVOb2dOTVZnQUJDTUlSRUlUQUFJYm5qVUNCSkVFRXhFa3pSZGoKR0RZR0FBdWhTUkNCd1FURHpFeFFvSGtaR1FMektyR0toU0hHTERIK3FCZUFCRE1RUS9pQjZBMzFZRENKNHlpVFRwU0xTVGNwYVY0NwpCaHZETlBGTnUrc1B2S2xJcUd3dVU4eEtKOEhTZ0JnUUdnUUdNUXVlOVlJaE1LdVF0V0JTTEFXVGdKeXBBN0VVT3RUbXZCTWZuL3RICjEzVFRHaEM4N2ZYTTg1MnlZNmNVeVk4S3lXanU5TU5mOWpwNzUrMUlKYXJWd3VhaXVydmtycVVkSllrcFpKcmxMUVVFNWozR2l2bmoKL29KQXhBd0lNaVNIdmprKzcveThOL3h3MkdsMDdiRWZaZ3RocVNwQ25XTTJOSy9JYk1kTUZNWDlrWGQyM1d5T2pYTnl1MStRRHpacQpuMitXMSs2VTNMUWt6RTdkclB2bTdhV1VVWUptM1FCaUJuR2swUmlGL3pqcy8vVHIxZmxsNEh1QkxYUzlaTjNaeW01djVFdlpsQ0pCCnpBUWlBeGFRUWhRTGlYdWJyaGZsNU1tNDJUVkhROWxvRHc5dS9PZlA4T2wycHBhMUVrU1NTVEROMmhlR0tJb05nUG1aWWVOcnZteE4KL3ZmVjFkL2V0dHA5SDZFc1pOTDNWeXU3dStYbERhZVVWa1dwa3NSZ0JoRWJDQUVtaXBpOU1HNTc4ZUg1NU5jM25mMWpyenZ5akJPVwpjOWJYdTZXdm5xNHNWZHlrZ0lLY1pVd2dNcUZoTXFBZ0p2Wmllbi9wZi90ejY5WGI1bUJFcVlSOFdQWS9mM3IzeVU0OW42TUp4OU13ClVrSmtraXFkSUVsQ013ekVORFNqVVFoamtvNUtTTlVkbUY4K05ILzQ3ZkJ0UndXQldYU3NUM2NXL3ZCNTZkNGQyMVVRczZNRVVvQ2UKbmVqSTBObk44SWRmTGw2OUhZdzhrWFBUOTFicjN6eFBieXlueWNpVDAvN2UrVld6ZTV2UHBYYnZyMi9mS1NZVFJFUlJ3Q2Rud3pmdgpUNGNEcjFZcWJLM1dhd3Y1eno2cGxtb3ArWS8rMFVuVEc0U3ZmeiszUlRjbGxqYVdDN1lGSW1hR1loa3dFTEc4YWVtZlg0YnZYdXRvClpDMWs1Zk1IOG90UEN5c2w5K1oyOVBKOTlQNmtmOW4xZ21pNnVZQjYzZHlwQ1IzRk9vNDE3R2FQZmorS3oyNDRZWThYank1M05yMG4KTzltZGxYeFpXQzhzNys5N3BqZWF2SG5mU1R1TzQ2U1c2a21MREFERllNUFVuK2gzUjUwMzcvdTluc2xuN01mM0t2LzZXYTVlc2ZmMgplMzkvY2Z6dVZQVEcwSXJ6dVdLbGxpdVVzcFBBSE95ZCtwUFJ3OGM3cFlwYnFWZXVoNE91TitsZWRLKzduZHRHOGw4KzNYNTJwNWg4CmZxY3ZPaS9mWDNVRzNwdjlicm1TY2pQMWdrdUNvQWgyWlBpeU4zNTkwcjFzZTlLaXU2dk9aODhxeFhyeS9WbnpQMy9xN2gwT2c4REsKWnQxcU5ibFFVa3RsMTdGbzVJZS92YnVkVG9Zcm0rdHVncFlyOExXODdqbFhYWEU1R0EwOWJ4RGUySkkzTmtwUEJMWDkvc0c3NkxJWgp2anZxTFM4WE1rN1NWbENBRENNK3Y4VlpJNTZFZXJXZTNkM0pyNjQ0allILzQrdlRaaXVxbHd1cGxGMG9wSkpKSFUwR1Y1ZmRyRzJ0CnJHU0s1Y0tnYjQxOUhuZGIvVUhMVHRpcnkvbEtCU012T3g3N1YrM2VpOThpTjU5ZVhYUjN0eXZkQnE1dStpZXQ2V2tyWEt1bWtrSW8Kc0FsRE5HNXBNQkFKSlpmcTd0M1Z0S0RvMWNIb3c4bjRmc2w1OXJDZUthWmlKZDVkZEY2ZDlCS2ExcFlyR1VjODNNb2VYVm5DbGdLQwpIRGxxaW1vcDhmV1RaQ1pUT094NDMzN2IrbkJrNnJYcFYxODRENWFMaDdYb3BqTnNUS1BUWGhENElDa1VpSU13N3ZiODZVVG5VdFpDCnhTM2s3SDdmZTN2UTZZOWxxWjU0ZERmamxqSmV4S05nY2wzSVVpVFRtYVFrRVlXa1kwc0lxNURQcjlReG5VeHl0bHdyWjhwbEs1UWEKWnRvY3FMM2p3ZU1kcDVSMUZpcnBsSnRvQjlQT1lCcUdtbDJsbUUwUStFTnZGRVhUYkZGV2lrb0tkZE1jTnpvVEw1TFhmWDhReGEyYgpZRFFNS25iaXo4ODN6cThtelp1Qml1bnFncVpCOHZZMGpPTitMa2RQTjV3bzRJdVRvTmNWVStqSTEwUHRuSFg4cStid1hxNWNLY3BjCkVxMTJQQmxNL1RCbWtWREdzQjhFNCtsRUc1MXlWQzRqdE5HZHR1ZFBJaDF4SE5Ob3JIOTkwemc1dnYzaTAvS1RaeXZqU1Avd1Erdm8KSlBhR0lXdDEyMDQ2VnYvTEwrc3JkMHEvdm14OC8rSmtaYTM2NExsY3FoVnZSbkxrVDFwZHVtdXkyUXluSFVCak9vNzhJTlRHVVQ2awpGNXN3Q2duYWRzaE9JZFEwSGF0VUpISnUrdEZtTHBySS9YTjFjcGxhckJNNS9rOEhlSEZvaHlHZ2JUR05FOHAzVXFuQXNYZDlmWHpECmJ4cHk3T2hQcFBzZmYzazJ3dGwxNDNZY0NHM1lUWm1rYllSRzVPdHBIRWNDeW9BTWt6RUVDQ21GRWdRZ2ptSkZkSGRqYVhjM3MzL1EKYWpTSE1adXJKbDkyZzdlWDZJK2sxaVFoVXJBbmZqaU80NWR2YmtmREJPczRSdFJvM1Z5Y0RSOC9XYXZWcXMxMk40NWpCb1FVUWdxQwpaQ09OQVFPS1FTQUxzQXlMT05ZNk5wSlppVkRLMEU3Q3pxQytKTGEydkw0WGsrMDBHbXJTUzl0UnhwQWhHRXV3bGlLUVlYOHk2ZmFzCnhacmEyQmpuc2lxWHpaeWVqRTVQSnY3RXNWZ0sxb0hod0lBaGlFaElFS0Frd1ZKU1NHRmdndEQ0UGx0Q1pOTzJ4dWo0L1ByM3cveTkKdTVWLys1UFQ3SXliUFRNTm85c0dkQlROL3ZGaVpnWXhHV1Z4dmVZODNVMG5zbTQrbDdXTjg5Zi8rWEJ4cVZPT3lybXVKZFU0Q01ZeApERmdwc3BTUUJKRUEwcFp3a2xKSW12b1lEblNDVkxWVUZNbjhhU3Y0cnhlM3I0K0RyRk5NYXR0TVJLMmNXVjRqS3pNSXhTVGdjS3g1Cnltdzd0SGJIZmJDZEsyVXBuMUFaMnoyNDlONWY5QU1UdWhtcldzNHBTblJHR0FhU0pkbU9UQ2FrSkZZVzROcXFsRldPdzRPeHZtbkgKUVV6VmFuRzU1cmU2dzZNTFZsYmJEc2tFMnA5TzgybDZ2cHRhcWFwRzIweW1Hc1pLSnQxYTNkM2V0SmNMaUthaktFSzczMys1MSsvNQowaGIrY3FWV0srZkNpRzVhOGREVGpvMWl6bklkSlFpS0RLVnNhNmxtZnpqbS9pQStiMDl1QitPRld2cnBYYnQ1T2Izb1ppNHVwNy9iCjdmdWJ1ZFhOdkdQcDVZeWJlRlFhZXRISW03Q3hzcGxrdHFqc2xKa0drNkdYdW0zNWJ3NGF4emQ2eW1vdEV6NjVtODNsN0t1bTEyaDYKbnVlWDByeFFzWk8yRkdERlRJNHQxeGNTMVR5NlBYM1ZITDIva0tXYTgyUXIyN211ZG44Sy9GRndjT3pIYk83dEZCZHJtV29oV1hJVgpRVWFSTWtZbExFVktEQU9NZkZ4M29qZDcvZjNqM3RoUE9BbjE3UDdDbzYxTWhQamd2SDE3MjRlT3FqbHJiY0Z4SEFtR1lnbUx4Rm9sCnNWRjNMbTc4Mjc3L3kzNnZWTTE5dVY3Njg3TzdyWnZUdHdmZHppRGhIVTVhdzZDem50UDN5dUtPWFhDbkNRVVlhZGdNeDNyL0l2eHgKYi9MMlpOaHVhZDkzVWxiNFlDMzd4K2ZybFd6eTFYSHIxY0Z0dnpzdEpNUjJQYlZSdFcwbG1FaUJTQWd1WmxQYjY0c2ZManZIMTk3UgpaZSs3RjZvaUVtdjE3RGQvV1pNSitmTEVHd2YrNWJVLzZGeDUzYUlsdHRLYmxxMEFRaGp6NmNYZ3I5OGZ2anlaamdLYnRYRnQ5WENyCjhzZXY3eFNLN3NubDhMc1g1NGZuUGFPdGhXciszbHE5bkVrSkNJQVVFUXV3bTdBZXJ0ZmJiVXpHMDdPUmVyRS9Hby8yLy9ERit1Tk4KOTkrL1dTNi91WGo5ZnRCcWlXbVFhSGltT1JXUnp0Z1NoaEFaMFp5b1cwLzd4a3RuSmd0WitYaHI4YXRISzZtVTlkMWU5MjgvSHgxYwpUcUxBV2M2blByMi85SEN0bEZhQ2lWaVFBaHNBU29weTBYNzZzTlFMdFAraDMrNFA5ODlhdzlHb2MxUFlmYlR4OU9uNjB2TGkrYmtlCkRNYlZtbGlvdVVySkdVa29SZlY2NnNudWVubWxrczNaNi9YVVF0Nkp4dWI3VjRmL3ZkZTU2bmdRVnIyVS8yU24vbXkzV0NwWWtIUHEKSWhORklBS3hCcVlSamh2QmoyOGFMOS9kWERWalArUjgybGxlTE4zZlNHOHVwMHFaaEd0Uk5pVXlyblNFRUFBTDB1QnBaUHErSHZpeApGK3IrTUx3NDk0NFB4bGZYZy9hUWJkdHMxZ2FmUEZ4OHVydTlzcEJLS29nWndoRW9qbUlRRTJtQUdUU094VlVuL0gxLytQUGU2T0o2CjBCMkV4RkU5cDljWEVvKzJ5azkzbHBhcmFVc3lRTVNBWUFNMllOL1FSZFA3N2NQMXV3L3Q4K3VnMjJQQUt1UnlxNHZaejNmMDduYXgKWENrbUxFRWdBUVBXSUZhaElBSVVHWUVZYkJ3bDF5cDJJVlZiS3FjK0hQSCs2YkRaQ3FlZXYzOHdEbjNiZFdNM1E0VTBLekpFek16RQpBQXZmRTVkbjhkdmZ2S096d0VCVTgxUXAyL2Z1SnJZM2loc0xtVnhhU1RHbjBJOWtUbXJPU3l4bVNTaXdSY1pPeTl4V2VyVzZ1TFZhCk9MdWMzRFFIM25pY3o3dFdVa0pxRU9nakxqTWdJQlFvWmFsNk1TdkpkdFB1UWwwdEx6dHJ5NGxTTG1OTEpYaEd5S0Fadk0rZXdCZ3cKcERFRXhwemdCSmhZZ0FWTll3ekh1anNjRHllZVZMSlNURmV5S2lsSlFoTEVuTFJCUWNTZG9kL3FqWU9ZWGRmTlo1MU1XaVlzRUVNQwpnbVo0emgvdEFSQkFZUndSa1RBekg0TG1mR3d3bThURWhpaGlqclF4ekVxUUxZd2tFTlRNZFppUmtHRVRHNDZaUVRTN2VHYzJBNE1rClNNNlFFdWFqYXlDSVFYRTRJaUZvZmpFTGdKZ0pZQ0ltTUxNQmdTRjV6blVzQ0NTWUNHQmg1bWFNQVRPWVprNExNVEhNekFsaUVFSCsKYzJzLytqcUFnUkppcHRvQVlvN3VOSE5hek56Tm1Qc3FER0RHWEhQZHMyR1lBeTVvSmhVQUU0RS9VanN4Z1NSNHBoWHpFZ244SDdzTAp2ZXBBRGNkQ0FBQUFKWFJGV0hSa1lYUmxPbU55WldGMFpRQXlNREkxTFRFeExUSTBWREF4T2pFeU9qTXlLekF3T2pBdzlHQTIzZ0FBCkFDVjBSVmgwWkdGMFpUcHRiMlJwWm5rQU1qQXlOUzB4TVMwd05WUXdOem93TWpveE55c3dNRG93TUk0ZnAvTUFBQUFBU1VWT1JLNUMKWUlJPQoiCiAgICAgICBpZD0iaW1hZ2UxMCIgLz4KICA8L2c+Cjwvc3ZnPgo='

//メニューに付けるアイコン
const menuIconURI = 'data:image/svg+xml;base64,PD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9Im5vIj8+CjwhLS0gQ3JlYXRlZCB3aXRoIElua3NjYXBlIChodHRwOi8vd3d3Lmlua3NjYXBlLm9yZy8pIC0tPgoKPHN2ZwogICB2ZXJzaW9uPSIxLjEiCiAgIGlkPSJzdmcyIgogICB3aWR0aD0iNDAiCiAgIGhlaWdodD0iNDAiCiAgIHZpZXdCb3g9IjAgMCA0MCA0MCIKICAgc29kaXBvZGk6ZG9jbmFtZT0idG1wLnBuZyIKICAgeG1sbnM6aW5rc2NhcGU9Imh0dHA6Ly93d3cuaW5rc2NhcGUub3JnL25hbWVzcGFjZXMvaW5rc2NhcGUiCiAgIHhtbG5zOnNvZGlwb2RpPSJodHRwOi8vc29kaXBvZGkuc291cmNlZm9yZ2UubmV0L0RURC9zb2RpcG9kaS0wLmR0ZCIKICAgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiCiAgIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIKICAgeG1sbnM6c3ZnPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CiAgPGRlZnMKICAgICBpZD0iZGVmczYiIC8+CiAgPHNvZGlwb2RpOm5hbWVkdmlldwogICAgIGlkPSJuYW1lZHZpZXc0IgogICAgIHBhZ2Vjb2xvcj0iI2ZmZmZmZiIKICAgICBib3JkZXJjb2xvcj0iIzAwMDAwMCIKICAgICBib3JkZXJvcGFjaXR5PSIwLjI1IgogICAgIGlua3NjYXBlOnNob3dwYWdlc2hhZG93PSIyIgogICAgIGlua3NjYXBlOnBhZ2VvcGFjaXR5PSIwLjAiCiAgICAgaW5rc2NhcGU6cGFnZWNoZWNrZXJib2FyZD0iMCIKICAgICBpbmtzY2FwZTpkZXNrY29sb3I9IiNkMWQxZDEiIC8+CiAgPGcKICAgICBpbmtzY2FwZTpncm91cG1vZGU9ImxheWVyIgogICAgIGlua3NjYXBlOmxhYmVsPSJJbWFnZSIKICAgICBpZD0iZzgiPgogICAgPGltYWdlCiAgICAgICB3aWR0aD0iNDAiCiAgICAgICBoZWlnaHQ9IjQwIgogICAgICAgcHJlc2VydmVBc3BlY3RSYXRpbz0ibm9uZSIKICAgICAgIHhsaW5rOmhyZWY9ImRhdGE6aW1hZ2UvcG5nO2Jhc2U2NCxpVkJPUncwS0dnb0FBQUFOU1VoRVVnQUFBQ2dBQUFBb0NBSUFBQUFEbkM4NkFBQUFCR2RCVFVFQUFMR1BDL3hoQlFBQUFDQmpTRkpOCkFBQjZKZ0FBZ0lRQUFQb0FBQUNBNkFBQWRUQUFBT3BnQUFBNm1BQUFGM0NjdWxFOEFBQUFCbUpMUjBRQS93RC9BUCtndmFlVEFBQUEKQjNSSlRVVUg2UXNZQ0NJaVl5UDQ5d0FBRFg5SlJFRlVXTU5GbU5lVEhFZHl4citzcXA3dW1SN3YxMkVkZHJFd0MwTUdhRVR4SHU0dQpUZy9VZy81YXZVakJDeDNGSTNrZ1FSQ0VXYXozT3p2ZTlNeTBxMG85ek9EVTBTOGRVWlgxWlZaV1ZQOCswaVlBMk1BQVpHQVJTTUlRCk13eUJBU2tObVFnaGdTeFlBR25FREpJc0JJZ3BCcGhBQm1TTUlBZ2lZbWhBTTRGZ0dLUmhBYkNncFFHekJNQWlCa0dCQ1FBUk1ZaVkKOFBGaEJvZ0FCa05BQUFBQllQQnNLQUZNREVBd1pnRkF6R0FRQ0JDelZXY2hDQ0FRRThBQUdDQ0F5WVFhQko1Tk53UUFaQUJvRWd3UQpTREFEQm1BUWdRbUdpRUdDQVEzSTJVSk1ER0l3aUFVenlHQWVrL0F4c1hrNjg1ZFlBVFQvSklBWXpNeGdJZ01Ba01RRXhpd1E0Mk5CCnlJQm5tYzNrejRMK2Y3a0lOS3NaUUF5QW1KZ0l6RHdYd2FSSS9qTjVOb2dOTVZnQUJDTUlSRUlUQUFJYm5qVUNCSkVFRXhFa3pSZGoKR0RZR0FBdWhTUkNCd1FURHpFeFFvSGtaR1FMektyR0toU0hHTERIK3FCZUFCRE1RUS9pQjZBMzFZRENKNHlpVFRwU0xTVGNwYVY0NwpCaHZETlBGTnUrc1B2S2xJcUd3dVU4eEtKOEhTZ0JnUUdnUUdNUXVlOVlJaE1LdVF0V0JTTEFXVGdKeXBBN0VVT3RUbXZCTWZuL3RICjEzVFRHaEM4N2ZYTTg1MnlZNmNVeVk4S3lXanU5TU5mOWpwNzUrMUlKYXJWd3VhaXVydmtycVVkSllrcFpKcmxMUVVFNWozR2l2bmoKL29KQXhBd0lNaVNIdmprKzcveThOL3h3MkdsMDdiRWZaZ3RocVNwQ25XTTJOSy9JYk1kTUZNWDlrWGQyM1d5T2pYTnl1MStRRHpacQpuMitXMSs2VTNMUWt6RTdkclB2bTdhV1VVWUptM1FCaUJuR2swUmlGL3pqcy8vVHIxZmxsNEh1QkxYUzlaTjNaeW01djVFdlpsQ0pCCnpBUWlBeGFRUWhRTGlYdWJyaGZsNU1tNDJUVkhROWxvRHc5dS9PZlA4T2wycHBhMUVrU1NTVEROMmhlR0tJb05nUG1aWWVOcnZteE4KL3ZmVjFkL2V0dHA5SDZFc1pOTDNWeXU3dStYbERhZVVWa1dwa3NSZ0JoRWJDQUVtaXBpOU1HNTc4ZUg1NU5jM25mMWpyenZ5akJPVwpjOWJYdTZXdm5xNHNWZHlrZ0lLY1pVd2dNcUZoTXFBZ0p2Wmllbi9wZi90ejY5WGI1bUJFcVlSOFdQWS9mM3IzeVU0OW42TUp4OU13ClVrSmtraXFkSUVsQ013ekVORFNqVVFoamtvNUtTTlVkbUY4K05ILzQ3ZkJ0UndXQldYU3NUM2NXL3ZCNTZkNGQyMVVRczZNRVVvQ2UKbmVqSTBObk44SWRmTGw2OUhZdzhrWFBUOTFicjN6eFBieXlueWNpVDAvN2UrVld6ZTV2UHBYYnZyMi9mS1NZVFJFUlJ3Q2Rud3pmdgpUNGNEcjFZcWJLM1dhd3Y1eno2cGxtb3ArWS8rMFVuVEc0U3ZmeiszUlRjbGxqYVdDN1lGSW1hR1loa3dFTEc4YWVtZlg0YnZYdXRvClpDMWs1Zk1IOG90UEN5c2w5K1oyOVBKOTlQNmtmOW4xZ21pNnVZQjYzZHlwQ1IzRk9vNDE3R2FQZmorS3oyNDRZWThYank1M05yMG4KTzltZGxYeFpXQzhzNys5N3BqZWF2SG5mU1R1TzQ2U1c2a21MREFERllNUFVuK2gzUjUwMzcvdTluc2xuN01mM0t2LzZXYTVlc2ZmMgplMzkvY2Z6dVZQVEcwSXJ6dVdLbGxpdVVzcFBBSE95ZCtwUFJ3OGM3cFlwYnFWZXVoNE91TitsZWRLKzduZHRHOGw4KzNYNTJwNWg4CmZxY3ZPaS9mWDNVRzNwdjlicm1TY2pQMWdrdUNvQWgyWlBpeU4zNTkwcjFzZTlLaXU2dk9aODhxeFhyeS9WbnpQMy9xN2gwT2c4REsKWnQxcU5ibFFVa3RsMTdGbzVJZS92YnVkVG9Zcm0rdHVncFlyOExXODdqbFhYWEU1R0EwOWJ4RGUySkkzTmtwUEJMWDkvc0c3NkxJWgp2anZxTFM4WE1rN1NWbENBRENNK3Y4VlpJNTZFZXJXZTNkM0pyNjQ0allILzQrdlRaaXVxbHd1cGxGMG9wSkpKSFUwR1Y1ZmRyRzJ0CnJHU0s1Y0tnYjQxOUhuZGIvVUhMVHRpcnkvbEtCU012T3g3N1YrM2VpOThpTjU5ZVhYUjN0eXZkQnE1dStpZXQ2V2tyWEt1bWtrSW8Kc0FsRE5HNXBNQkFKSlpmcTd0M1Z0S0RvMWNIb3c4bjRmc2w1OXJDZUthWmlKZDVkZEY2ZDlCS2ExcFlyR1VjODNNb2VYVm5DbGdLQwpIRGxxaW1vcDhmV1RaQ1pUT094NDMzN2IrbkJrNnJYcFYxODRENWFMaDdYb3BqTnNUS1BUWGhENElDa1VpSU13N3ZiODZVVG5VdFpDCnhTM2s3SDdmZTN2UTZZOWxxWjU0ZERmamxqSmV4S05nY2wzSVVpVFRtYVFrRVlXa1kwc0lxNURQcjlReG5VeHl0bHdyWjhwbEs1UWEKWnRvY3FMM2p3ZU1kcDVSMUZpcnBsSnRvQjlQT1lCcUdtbDJsbUUwUStFTnZGRVhUYkZGV2lrb0tkZE1jTnpvVEw1TFhmWDhReGEyYgpZRFFNS25iaXo4ODN6cThtelp1Qml1bnFncVpCOHZZMGpPTitMa2RQTjV3bzRJdVRvTmNWVStqSTEwUHRuSFg4cStid1hxNWNLY3BjCkVxMTJQQmxNL1RCbWtWREdzQjhFNCtsRUc1MXlWQzRqdE5HZHR1ZFBJaDF4SE5Ob3JIOTkwemc1dnYzaTAvS1RaeXZqU1Avd1Erdm8KSlBhR0lXdDEyMDQ2VnYvTEwrc3JkMHEvdm14OC8rSmtaYTM2NExsY3FoVnZSbkxrVDFwZHVtdXkyUXluSFVCak9vNzhJTlRHVVQ2awpGNXN3Q2duYWRzaE9JZFEwSGF0VUpISnUrdEZtTHBySS9YTjFjcGxhckJNNS9rOEhlSEZvaHlHZ2JUR05FOHAzVXFuQXNYZDlmWHpECmJ4cHk3T2hQcFBzZmYzazJ3dGwxNDNZY0NHM1lUWm1rYllSRzVPdHBIRWNDeW9BTWt6RUVDQ21GRWdRZ2ptSkZkSGRqYVhjM3MzL1EKYWpTSE1adXJKbDkyZzdlWDZJK2sxaVFoVXJBbmZqaU80NWR2YmtmREJPczRSdFJvM1Z5Y0RSOC9XYXZWcXMxMk40NWpCb1FVUWdxQwpaQ09OQVFPS1FTQUxzQXlMT05ZNk5wSlppVkRLMEU3Q3pxQytKTGEydkw0WGsrMDBHbXJTUzl0UnhwQWhHRXV3bGlLUVlYOHk2ZmFzCnhacmEyQmpuc2lxWHpaeWVqRTVQSnY3RXNWZ0sxb0hod0lBaGlFaElFS0Frd1ZKU1NHRmdndEQ0UGx0Q1pOTzJ4dWo0L1ByM3cveTkKdTVWLys1UFQ3SXliUFRNTm85c0dkQlROL3ZGaVpnWXhHV1Z4dmVZODNVMG5zbTQrbDdXTjg5Zi8rWEJ4cVZPT3lybXVKZFU0Q01ZeApERmdwc3BTUUJKRUEwcFp3a2xKSW12b1lEblNDVkxWVUZNbjhhU3Y0cnhlM3I0K0RyRk5NYXR0TVJLMmNXVjRqS3pNSXhTVGdjS3g1Cnltdzd0SGJIZmJDZEsyVXBuMUFaMnoyNDlONWY5QU1UdWhtcldzNHBTblJHR0FhU0pkbU9UQ2FrSkZZVzROcXFsRldPdzRPeHZtbkgKUVV6VmFuRzU1cmU2dzZNTFZsYmJEc2tFMnA5TzgybDZ2cHRhcWFwRzIweW1Hc1pLSnQxYTNkM2V0SmNMaUthaktFSzczMys1MSsvNQowaGIrY3FWV0srZkNpRzVhOGREVGpvMWl6bklkSlFpS0RLVnNhNmxtZnpqbS9pQStiMDl1QitPRld2cnBYYnQ1T2Izb1ppNHVwNy9iCjdmdWJ1ZFhOdkdQcDVZeWJlRlFhZXRISW03Q3hzcGxrdHFqc2xKa0drNkdYdW0zNWJ3NGF4emQ2eW1vdEV6NjVtODNsN0t1bTEyaDYKbnVlWDByeFFzWk8yRkdERlRJNHQxeGNTMVR5NlBYM1ZITDIva0tXYTgyUXIyN211ZG44Sy9GRndjT3pIYk83dEZCZHJtV29oV1hJVgpRVWFSTWtZbExFVktEQU9NZkZ4M29qZDcvZjNqM3RoUE9BbjE3UDdDbzYxTWhQamd2SDE3MjRlT3FqbHJiY0Z4SEFtR1lnbUx4Rm9sCnNWRjNMbTc4Mjc3L3kzNnZWTTE5dVY3Njg3TzdyWnZUdHdmZHppRGhIVTVhdzZDem50UDN5dUtPWFhDbkNRVVlhZGdNeDNyL0l2eHgKYi9MMlpOaHVhZDkzVWxiNFlDMzd4K2ZybFd6eTFYSHIxY0Z0dnpzdEpNUjJQYlZSdFcwbG1FaUJTQWd1WmxQYjY0c2ZManZIMTk3UgpaZSs3RjZvaUVtdjE3RGQvV1pNSitmTEVHd2YrNWJVLzZGeDUzYUlsdHRLYmxxMEFRaGp6NmNYZ3I5OGZ2anlaamdLYnRYRnQ5WENyCjhzZXY3eFNLN3NubDhMc1g1NGZuUGFPdGhXciszbHE5bkVrSkNJQVVFUXV3bTdBZXJ0ZmJiVXpHMDdPUmVyRS9Hby8yLy9ERit1Tk4KOTkrL1dTNi91WGo5ZnRCcWlXbVFhSGltT1JXUnp0Z1NoaEFaMFp5b1cwLzd4a3RuSmd0WitYaHI4YXRISzZtVTlkMWU5MjgvSHgxYwpUcUxBV2M2blByMi85SEN0bEZhQ2lWaVFBaHNBU29weTBYNzZzTlFMdFAraDMrNFA5ODlhdzlHb2MxUFlmYlR4OU9uNjB2TGkrYmtlCkRNYlZtbGlvdVVySkdVa29SZlY2NnNudWVubWxrczNaNi9YVVF0Nkp4dWI3VjRmL3ZkZTU2bmdRVnIyVS8yU24vbXkzV0NwWWtIUHEKSWhORklBS3hCcVlSamh2QmoyOGFMOS9kWERWalArUjgybGxlTE4zZlNHOHVwMHFaaEd0Uk5pVXlyblNFRUFBTDB1QnBaUHErSHZpeApGK3IrTUx3NDk0NFB4bGZYZy9hUWJkdHMxZ2FmUEZ4OHVydTlzcEJLS29nWndoRW9qbUlRRTJtQUdUU094VlVuL0gxLytQUGU2T0o2CjBCMkV4RkU5cDljWEVvKzJ5azkzbHBhcmFVc3lRTVNBWUFNMllOL1FSZFA3N2NQMXV3L3Q4K3VnMjJQQUt1UnlxNHZaejNmMDduYXgKWENrbUxFRWdBUVBXSUZhaElBSVVHWUVZYkJ3bDF5cDJJVlZiS3FjK0hQSCs2YkRaQ3FlZXYzOHdEbjNiZFdNM1E0VTBLekpFek16RQpBQXZmRTVkbjhkdmZ2S096d0VCVTgxUXAyL2Z1SnJZM2loc0xtVnhhU1RHbjBJOWtUbXJPU3l4bVNTaXdSY1pPeTl4V2VyVzZ1TFZhCk9MdWMzRFFIM25pY3o3dFdVa0pxRU9nakxqTWdJQlFvWmFsNk1TdkpkdFB1UWwwdEx6dHJ5NGxTTG1OTEpYaEd5S0Fadk0rZXdCZ3cKcERFRXhwemdCSmhZZ0FWTll3ekh1anNjRHllZVZMSlNURmV5S2lsSlFoTEVuTFJCUWNTZG9kL3FqWU9ZWGRmTlo1MU1XaVlzRUVNQwpnbVo0emgvdEFSQkFZUndSa1RBekg0TG1mR3d3bThURWhpaGlqclF4ekVxUUxZd2tFTlRNZFppUmtHRVRHNDZaUVRTN2VHYzJBNE1rClNNNlFFdWFqYXlDSVFYRTRJaUZvZmpFTGdKZ0pZQ0ltTUxNQmdTRjV6blVzQ0NTWUNHQmg1bWFNQVRPWVprNExNVEhNekFsaUVFSCsKYzJzLytqcUFnUkppcHRvQVlvN3VOSE5hek56Tm1Qc3FER0RHWEhQZHMyR1lBeTVvSmhVQUU0RS9VanN4Z1NSNHBoWHpFZ244SDdzTAp2ZXBBRGNkQ0FBQUFKWFJGV0hSa1lYUmxPbU55WldGMFpRQXlNREkxTFRFeExUSTBWREF4T2pFeU9qTXlLekF3T2pBdzlHQTIzZ0FBCkFDVjBSVmgwWkdGMFpUcHRiMlJwWm5rQU1qQXlOUzB4TVMwd05WUXdOem93TWpveE55c3dNRG93TUk0ZnAvTUFBQUFBU1VWT1JLNUMKWUlJPQoiCiAgICAgICBpZD0iaW1hZ2UxMCIgLz4KICA8L2c+Cjwvc3ZnPgo='


//メニューで使う配列
const PeripheralsMenus = {
    menuSensors: {
	items: [
	    { id: 'peripherals.menu_BMP280', default: 'BMP280', value: 'BMP280' },
	    { id: 'peripherals.menu_BMP581', default: 'BMP581', value: 'BMP581' },
	    { id: 'peripherals.menu_DPS310', default: 'DPS310', value: 'DPS310' },
	    { id: 'peripherals.menu_QMP6988', default: 'QMP6988',value: 'QMP6988' },
	    { id: 'peripherals.menu_SHT30',  default: 'SHT30',  value: 'SHT30' },
	    { id: 'peripherals.menu_SHT35',  default: 'SHT35',  value: 'SHT35' },
	    { id: 'peripherals.menu_SHT40',  default: 'SHT40',  value: 'SHT40' },
	    { id: 'peripherals.menu_SCD30',  default: 'SCD30',  value: 'SCD30' },
	    { id: 'peripherals.menu_SCD41',  default: 'SCD41',  value: 'SCD41' },
	    { id: 'peripherals.menu_BME688', default: 'BME688', value: 'BME688' },
	    { id: 'peripherals.menu_BH1750FVI', default: 'BH1750FVI', value: 'BH1750FVI' },
	    { id: 'peripherals.menu_VL53L0X',default: 'VL53L0X',value: 'VL53L0X' },
	    { id: 'peripherals.menu_VL53L1X',default: 'VL53L1X',value: 'VL53L1X' }
	]
    },
    menuTargets: {
	items: [
	    { id: 'peripherals.menu_pres', default: 'Pressure',    value: 'pressure' },
	    { id: 'peripherals.menu_temp', default: 'Temperature', value: 'temperature' },
	    { id: 'peripherals.menu_humi', default: 'Humidity',    value: 'humidity' },
	    { id: 'peripherals.menu_co2',  default: 'CO2',         value: 'co2'},
	    { id: 'peripherals.menu_dist', default: 'Distance',    value: 'distance'},
	    { id: 'peripherals.menu_lux',  default: 'lux',         value: 'lux'}
	]
    },    
    menuCOLOR: {
	items: [
	    {id: 'm5unified.menuColor01', default: 'BLACK',   value: '[0,0,0]' },
	    {id: 'm5unified.menuColor02', default: 'WHITE',   value: '[255,255,255]' },
	    {id: 'm5unified.menuColor03', default: 'RED',     value: '[255,0,0]' },
	    {id: 'm5unified.menuColor04', default: 'GREEN',   value: '[0,255,0]' },
	    {id: 'm5unified.menuColor05', default: 'BLUE',    value: '[0,0,255]' },
	    {id: 'm5unified.menuColor06', default: 'YELLOW',  value: '[255,255,0]' },
	    {id: 'm5unified.menuColor07', default: 'CYAN',    value: '[0,255,255]' },
	    {id: 'm5unified.menuColor08', default: 'MAGENTA', value: '[255,0,255]' },
	    {id: 'm5unified.menuColor09', default: 'GRAY',    value: '[128,128,128]' },
	    {id: 'm5unified.menuColor10', default: 'SILVER',  value: '[192,192,192]' },
	    {id: 'm5unified.menuColor11', default: 'MAROON',  value: '[128,0,0]' },
	    {id: 'm5unified.menuColor12', default: 'OLIVE',   value: '[128,128,0]' },
	    {id: 'm5unified.menuColor13', default: 'TEAL',    value: '[0,128,128]' },
	    {id: 'm5unified.menuColor14', default: 'NAVY',    value: '[0,0,128]' },
	    {id: 'm5unified.menuColor15', default: 'PURPLE',  value: '[128,0,128]' },
	    {id: 'm5unified.menuColor16', default: 'ORANGE',  value: '[255,165,0]' },
	    {id: 'm5unified.menuColor17', default: 'PINK',    value: '[255,192,203]' },
	    {id: 'm5unified.menuColor18', default: 'BROWN',   value: '[165,42,42]' },
	    {id: 'm5unified.menuColor19', default: 'GOLD',    value: '[255,215,0]' }
	]
    },
    menuFILL: {
	items: [
	    { text: 'OFF', value: 'false'},
	    { text: 'ON',  value: 'true'}
	]
    },
    menuSensors2: {
	items: [
	    { text: 'PCF85063', value: 'PCF85063' },
	    { text: 'RX8035SA', value: 'RX8035SA' },
	]
    },
    menuLCD: {
	items: [
	    { text: 'AQM0802A', value: 'AQM0802A' },
	]
    },
    menuTime: {
	items: [
	    {id: 'mctboard.menuTime_str_datetime', default: '%Y%m%d %H%M%S', value: 'datetime' },
	    {id: 'mctboard.menuTime_str_date', default: '%Y-%m-%d', value: 'date' },
	    {id: 'mctboard.menuTime_str_time', default: '%H:%M:%S', value: 'time' },
	    {id: 'mctboard.menuTime_year', default: '%Y', value: 'year' },
	    {id: 'mctboard.menuTime_mon',  default: '%m', value: 'mon' },
	    {id: 'mctboard.menuTime_mday', default: '%d', value: 'mday' },
	    {id: 'mctboard.menuTime_wday', default: '%w', value: 'wday' },
	    {id: 'mctboard.menuTime_hour', default: '%H', value: 'hour' },
	    {id: 'mctboard.menuTime_min',  default: '%M', value: 'min' },
	    {id: 'mctboard.menuTime_sec',  default: '%S', value: 'sec' },
	    {id: 'mctboard.menuTime_msec', default: '%ms', value: 'msec' }
	]
    },
    menuSDopen: {
	items: [
	    {id: 'mctboard.menuSDopen_w', default: '(new)', value: 'w' },
	    {id: 'mctboard.menuSDopen_a', default: '(add)', value: 'a' },
	    {id: 'mctboard.menuSDopen_r', default: '(read)',value: 'r' }
	]
    },
    menuSDread: {
	items: [
	    {id: 'mctboard.menuSDread_read', default: '(all lines)', value: 'read' },
	    {id: 'mctboard.menuSDread_gets', default: '(1 line)',    value: 'gets' }
	]
    }
};

function createMenuItems(menuKey) {
    return PeripheralsMenus[menuKey].items.map(item => ({
        text: item.text || formatMessage({ id: item.id, default: item.default }),
        value: item.value
    }));
}

//クラス定義
class Peripherals {
    constructor (runtime) {
        this.runtime = runtime;
    }

    //ブロック定義
    getInfo () {
        return {
            id: 'peripherals',
            name: formatMessage({
                id: 'peripherals.name',
                default: 'Peripherals'
            }),
            menuIconURI: menuIconURI,
            blockIconURI: blockIconURI,
	    color1: '#CE93D8',
	    color2: '#AB47BC',
	    color3: '#8E24AA',
            blocks: [
                {
                    opcode: 'i2c_sensor_init',
                    text: formatMessage({
                        id: 'peripherals.i2c_sensor_init',
                        default: 'I2C: setup [SENSOR]'
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        SENSOR: {
                            type: ArgumentType.STRING,
                            menu: 'menuSensors'
                        }
                    }
                },
                {
                    opcode: 'i2c_sensor_read',
                    text: formatMessage({
                        id: 'peripherals.i2c_sensor_read',
                        default: 'I2C: [SENSOR] fetch all data' 
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        SENSOR: {
                            type: ArgumentType.STRING,
                            menu: 'menuSensors'
                        }
                    }		    
                }, 
                {
                    opcode: 'i2c_sensor_value',
                    text: formatMessage({
                        id: 'peripherals.i2c_sensor_value',
                        default: 'I2C: [TARGET] of [SENSOR]' 
                    }),
                    blockType: BlockType.REPORTER,
                    arguments: {
                        SENSOR: {
                            type: ArgumentType.STRING,
                            menu: 'menuSensors'
                        },
                        TARGET: {
                            type: ArgumentType.STRING,
                            menu: 'menuTargets'
                        }
                    }		    
                },
                {
                    opcode: 'lcd_init',
                    text: formatMessage({
                        id: 'peripherals.lcd_init',
                        default: 'LCD: setup [LCD]'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        LCD: {
                            type: ArgumentType.STRING,
                            menu: 'menuLCD'
                        }
                    }
                },
                {
                    opcode: 'lcd_clear',
                    text: formatMessage({
                        id: 'peripherals.lcd_clear',
                        default: 'LCD: [LCD] clear',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        LCD: {
                            type: ArgumentType.STRING,
                            menu: 'menuLCD'
			}
                    }
                },		
                {
                    opcode: 'lcd_cursor',
                    text: formatMessage({
                        id: 'peripherals.lcd_cursor',
                        default: 'LCD: [LCD] set cursor to line [LINE]',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        LCD: {
                            type: ArgumentType.STRING,
                            menu: 'menuLCD'
			},
			LINE: { type: ArgumentType.NUMBER, defaultValue: 1 }
                    }
                },
                {
                    opcode: 'lcd_puts',
                    text: formatMessage({
                        id: 'peripherals.lcd_puts',
                        default: 'LCD: [LCD] print [TEXT]',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        LCD: {
                            type: ArgumentType.STRING,
                            menu: 'menuLCD'
			},
			TEXT: { type: ArgumentType.STRING, defaultValue: "hogehoge" }
		    }
                },
/*
                {
                    opcode: 'lcdspi_init',
                    text: formatMessage({
                        id: 'peripherals.lcdspi_init',
                        default: 'LCDSPI: setup ILI934x (M5 Stack basic)'
                    }),
                    blockType: BlockType.COMMAND,
                },
                {
                    opcode: 'lcdspi_clear',
                    text: formatMessage({
                        id: 'peripherals.lcdspi_clear',
                        default: 'LCDSPI: clear Display. color: [COLOR]'
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        COLOR: { type: ArgumentType.STRING, menu: 'menuCOLOR' },
                    }
                },
                {
                    opcode: 'lcdspi_rect',
                    text: formatMessage({
                        id: 'peripherals.lcdspi_rect',
                        default: 'LCDSPI: draw rectangle. position: ([POS1],[POS2]), size: ([SIZE1],[SIZE2]), color: [COLOR], fill: [FILL]'
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        POS1:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        POS2:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        SIZE1: { type: ArgumentType.NUMBER, defaultValue: 40},
                        SIZE2: { type: ArgumentType.NUMBER, defaultValue: 40},
                        COLOR: { type: ArgumentType.STRING, menu: 'menuCOLOR' },			
                        FILL:  { type: ArgumentType.STRING, menu: 'menuFILL' }
                    }
                },
                {
                    opcode: 'lcdspi_circle',
                    text: formatMessage({
                        id: 'peripherals.lcdspi_circle',
                        default: 'LCDSPI: draw circle. position: ([POS1],[POS2]), radius: [RADIUS], color: [COLOR], fill: [FILL]'
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        POS1:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        POS2:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        RADIUS:{ type: ArgumentType.NUMBER, defaultValue: 20},
                        COLOR: { type: ArgumentType.STRING, menu: 'menuCOLOR' },			
                        FILL:  { type: ArgumentType.STRING, menu: 'menuFILL' }
                    }
                },
                {
                    opcode: 'lcdspi_line',
                    text: formatMessage({
                        id: 'peripherals.lcdspi_line',
                        default: 'LCDSPI: draw line. pos_from: ([POS1],[POS2]), pos_end: ([POS3],[POS4]), width: [WIDTH], color: [COLOR]'
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        POS1:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        POS2:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        POS3:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        POS4:  { type: ArgumentType.NUMBER, defaultValue: 50},
                        WIDTH: { type: ArgumentType.NUMBER, defaultValue: 3},
                        COLOR: { type: ArgumentType.STRING, menu: 'menuCOLOR' }
                    }
                },
		{                    
                    opcode :'lcdspi_text',
                    text: formatMessage({
                        id: 'peripherals.lcdspi_text',
                        default:'LCDSPI: draw [TEXT]. pos: ([POS1],[POS2]), pointsize: [SIZE], color: [COLOR], backgroud_color: [COLOR2]'
                    }),
                    blockType:BlockType.COMMAND,
                    arguments: {
                        TEXT:  { type: ArgumentType.STRING, defaultValue: "text"},
                        POS1:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        POS2:  { type: ArgumentType.NUMBER, defaultValue: 10},
                        SIZE:  { type: ArgumentType.NUMBER, defaultValue: 12},
                        COLOR: { type: ArgumentType.STRING, menu: 'menuCOLOR' },
                        COLOR2:{ type: ArgumentType.STRING, menu: 'menuCOLOR' }
                    }
                },
*/		    
                {
                    opcode: 'time_sync_ntp',
                    text: formatMessage({
                        id: 'peripherals.time_sync_ntp',
                        default: 'Time: setup using [NTP]'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
                        NTP: {
                            type: ArgumentType.STRING,
                            defaultValue: 'ntp.nict.jp'
                        }
                    }
                },
                {
                    opcode: 'time_mktime',
                    text: formatMessage({
                        id: 'peripherals.time_mktime',
                        default: 'Time: setup using year:[YEAR],month:[MON],day:[DAY],hour:[HOUR],minute:[MIN],second:[SEC]',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
			YEAR: { type: ArgumentType.NUMBER, defaultValue: 2025 },
			MON:  { type: ArgumentType.NUMBER, defaultValue: 12 },
			DAY:  { type: ArgumentType.NUMBER, defaultValue: 31 },
			HOUR: { type: ArgumentType.NUMBER, defaultValue: 23 },
			MIN:  { type: ArgumentType.NUMBER, defaultValue: 59 },
			SEC:  { type: ArgumentType.NUMBER, defaultValue: 30 }
                    }
                },
                {
                    opcode: 'time_now',
                    text: formatMessage({
                        id: 'peripherals.time_now',
                        default: 'Time: insert current time',
                    }),		    		    
                    blockType: BlockType.COMMAND,
                },
                {
                    opcode: 'time_value',
                    text: formatMessage({
                        id: 'peripherals.time_value',
                        default: 'Time: [TARGET]',
                    }),		    		    
                    blockType: BlockType.REPORTER,
                    arguments: {
			TARGET: { type: ArgumentType.STRING, menu: 'menuTime' }
                    }
                },
		{
		    opcode: 'wifi_init',
		    text: formatMessage({
                        id: 'peripherals.wifi_init',
                        default: 'Wi-Fi: setup',
                    }),	
                    blockType: BlockType.COMMAND,   
                },
		{
		    opcode: 'wifi_connect',
		    text: formatMessage({
                        id: 'peripherals.wifi_connect',
                        default: 'Wi-Fi: connect using SSID=[SSID], passphrase=[PASS]',
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
			SSID: { type: ArgumentType.STRING, defaultValue: "SugiyamaLab" },
			PASS: { type: ArgumentType.STRING, defaultValue: "hogehoge" }
                    }
                },
                {
                    opcode: 'wifi_connected',
                    text: formatMessage({
                        id: 'peripherals.wifi_connected',
                        default: 'Wi-Fi: connected?'
                    }),
		    blockType: BlockType.BOOLEAN,
                },
                {
                    opcode: 'http_get',
                    text: formatMessage({
                        id: 'peripherals.http_get',
                        default: 'WI-Fi: HTTP GET, URL = [URL]'
                    }),		    		    
                    blockType: BlockType.REPORTER,
                    arguments: {
			URL: { type: ArgumentType.STRING, defaultValue: "https://my.gfd-dennou.org/hoge.php?name=hero&cal=20" }
                    }
                },
                {
                    opcode: 'http_post',
                    text: formatMessage({
                        id: 'peripherals.http_post',
                        default: 'Wi-Fi: HTTP POST, URL = [URL], JSON data = [DATA]'
                    }),		    		    
                    blockType: BlockType.REPORTER,
                    arguments: {
			URL: { type: ArgumentType.STRING, defaultValue: "https://my.gfd-dennou.org/hoge.php" },
			DATA: { type: ArgumentType.STRING, defaultValue: "{\"name\":\"hero\", \"tel\":\"foo\", \"num\":23}" }
                    }
                },
                {
                    opcode: 'sd_init',
                    text: formatMessage({
                        id: 'peripherals.sd_init',
                        default: 'SD: mount (cs_pin:[PIN], mount_point:[DIR])'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
			PIN: { type: ArgumentType.NUMBER, defaultValue: 2 },
			DIR: { type: ArgumentType.STRING, defaultValue: "/sd" },
                    }
                },
                {
                    opcode: 'sd_open',
                    text: formatMessage({
                        id: 'peripherals.sd_open',
                        default: 'SD+File: open [FILE] (mode:[MODE])'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
			FILE: { type: ArgumentType.STRING, defaultValue: "/sd/filename.txt" },
			MODE: { type: ArgumentType.STRING, menu: 'menuSDopen' }
                    }
                },
                {
                    opcode: 'sd_puts',
                    text: formatMessage({
                        id: 'peripherals.sd_puts',
                        default: 'SD+File: puts [TEXT]'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                    arguments: {
			TEXT: { type: ArgumentType.STRING, defaultValue: "Hello World!" }
                    }
                },
                {
                    opcode: 'sd_gets',
                    text: formatMessage({
                        id: 'peripherals.sd_gets',
                        default: 'SD+File: [MODE]'
                    }),
                    blockType: BlockType.REPORTER,
                    arguments: {
			MODE: { type: ArgumentType.STRING, menu: 'menuSDread' }
                    }
                },
                {
                    opcode: 'sd_close',
                    text: formatMessage({
                        id: 'peripherals.sd_close',
                        default: 'SD+File: close'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                },
                {
                    opcode: 'sd_umount',
                    text: formatMessage({
                        id: 'peripherals.sd_umount',
                        default: 'SD: umount'
                    }),		    		    
                    blockType: BlockType.COMMAND,
                },
            ],
	    menus: {
		menuSensors:  { acceptReporters: false, items: createMenuItems('menuSensors')},
		menuSensors2: { acceptReporters: false, items: createMenuItems('menuSensors2')},
		menuTargets:  { acceptReporters: false, items: createMenuItems('menuTargets')},
		menuLCD:      { acceptReporters: false, items: createMenuItems('menuLCD')},
		menuCOLOR:  { acceptReporters: false, items: createMenuItems('menuCOLOR') },
		menuFILL:   { acceptReporters: false, items: createMenuItems('menuFILL') },
                menuTime:   { acceptReporters: false, items: createMenuItems('menuTime')},
		menuSDopen:{ acceptReporters: false, items: createMenuItems('menuSDopen') },
		menuSDread:{ acceptReporters: false, items: createMenuItems('menuSDread') }		
            }
	};
    }
    
    // クリックされた時の挙動．何もしない．   
    i2c_sensor_init () {}
    i2c_sensor_read () {}
    i2c_sensor_value () {}
//    lcdspi_init(){}
//    lcdspi_clear() {}
//    lcdspi_rect() {}
//    lcdspi_circle() {}
//    lcdspi_text() {}
//    lcdspi_line() {}
    lcd_init(){}
    lcd_cursor(){}
    lcd_puts(){}
    lcd_clear(){}
    time_sync_ntp(){}
    time_mktime(){}
    time_now(){}
    time_value(){}    
    wifi_init(){}
    wifi_connect(){}
    wifi_connected(){}
    http_get(){}
    http_post(){}
    sd_init(){}
    sd_open(){}
    sd_puts(){}
    sd_gets(){}
    sd_close(){}
    sd_umount(){}
}

module.exports = Peripherals
